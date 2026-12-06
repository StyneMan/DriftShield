import type { Guard, Infer, Issue, ParseContext, Schema } from "driftshield";
import { useCallback, useEffect, useRef, useState } from "react";
import { useGuard } from "./context";
import { throwOnStrictDrift } from "./strict";

/** Why a request produced no data to parse. */
export type SafeFetchErrorKind = "network" | "http" | "json";

/**
 * A transport failure: the request failed, the status was not 2xx, or the body was not JSON.
 * Drift in a valid JSON body is never a `SafeFetchError`; it shows up in `issues`.
 */
export class SafeFetchError extends Error {
  readonly kind: SafeFetchErrorKind;
  readonly url: string;
  /** HTTP status for "http" and "json" errors. */
  readonly status: number | undefined;
  /** The underlying error (for "network" and "json"). */
  readonly cause: unknown;

  constructor(
    kind: SafeFetchErrorKind,
    url: string,
    message: string,
    status?: number,
    cause?: unknown,
  ) {
    super(message);
    this.name = "SafeFetchError";
    this.kind = kind;
    this.url = url;
    this.status = status;
    this.cause = cause;
  }
}

export type SafeFetchStatus = "idle" | "loading" | "success" | "error";

/** Options for `useSafeFetch`. */
export interface SafeFetchOptions {
  /** Overrides the schema name reported to `onDrift`. The URL is always forwarded. */
  schemaName?: string;
  /** Custom fetch implementation. Defaults to the global `fetch` at request time. */
  fetch?: (input: string, init?: RequestInit) => Promise<Response>;
}

interface Base {
  /** Starts a new request for the current URL, cancelling any request in flight. */
  refetch: () => void;
}

/** State of a `useSafeFetch` call, discriminated on `status`. */
export type SafeFetchResult<T> = Base &
  (
    | { status: "idle"; data: undefined; issues: Issue[]; ok: false; error: null }
    /** `data` keeps the previous result while refetching the same URL. */
    | { status: "loading"; data: T | undefined; issues: Issue[]; ok: boolean; error: null }
    | { status: "success"; data: T; issues: Issue[]; ok: boolean; error: null }
    | { status: "error"; data: undefined; issues: Issue[]; ok: false; error: SafeFetchError }
  );

type Settled<T> =
  | { key: string; url: string; status: "success"; data: T; issues: Issue[]; ok: boolean }
  | { key: string; url: string; status: "error"; error: SafeFetchError };

const EMPTY: Issue[] = [];

async function request(
  fetchImpl: NonNullable<SafeFetchOptions["fetch"]>,
  url: string,
  init: RequestInit,
): Promise<{ raw: unknown } | { error: SafeFetchError }> {
  let response: Response;
  let text: string;
  try {
    response = await fetchImpl(url, init);
  } catch (e) {
    return {
      error: new SafeFetchError("network", url, `Request failed: ${messageOf(e)}`, undefined, e),
    };
  }
  if (!response.ok) {
    return {
      error: new SafeFetchError(
        "http",
        url,
        `HTTP ${response.status} from ${url}`,
        response.status,
      ),
    };
  }
  try {
    text = await response.text();
  } catch (e) {
    return {
      error: new SafeFetchError(
        "network",
        url,
        `Could not read body: ${messageOf(e)}`,
        response.status,
        e,
      ),
    };
  }
  try {
    return { raw: JSON.parse(text) as unknown };
  } catch (e) {
    return {
      error: new SafeFetchError("json", url, `Invalid JSON: ${messageOf(e)}`, response.status, e),
    };
  }
}

function messageOf(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

function load<S extends Schema>(
  guard: Guard,
  schema: S,
  url: string,
  key: string,
  init: RequestInit,
  options: SafeFetchOptions | undefined,
): Promise<Settled<Infer<S>> | null> {
  const fetchImpl = options?.fetch ?? ((input: string, i?: RequestInit) => fetch(input, i));
  const signal = init.signal;
  return request(fetchImpl, url, init).then((res) => {
    // Aborted requests (unmount, URL change, refetch, StrictMode remount) never touch state.
    if (signal?.aborted) return null;
    if ("error" in res) return { key, url, status: "error", error: res.error };
    const context: ParseContext = { url };
    if (options?.schemaName !== undefined) context.schemaName = options.schemaName;
    const parsed = guard.safeParse(schema, res.raw, context);
    return { key, url, status: "success", data: parsed.data, issues: parsed.issues, ok: parsed.ok };
  });
}

/**
 * Fetches JSON from `url` and parses it with the provider's guard.
 *
 * - `url === null` means idle: nothing is fetched.
 * - Changing `url`, calling `refetch` or unmounting aborts the request in flight, and no state
 *   is updated afterwards. Safe under React StrictMode's double effects.
 * - Network failures, non-2xx statuses and invalid JSON set `status: "error"` and `error`;
 *   they are never thrown.
 * - Drift in the body is reported in `issues`. In strict mode it throws a `DriftError` during
 *   render, for `<DriftBoundary>` to catch.
 * - `init`, `schema` and `options` are read when a request starts; changing them alone does not
 *   refetch. Call `refetch()` or change the URL.
 */
export function useSafeFetch<S extends Schema>(
  schema: S,
  url: string | null,
  init?: RequestInit,
  options?: SafeFetchOptions,
): SafeFetchResult<Infer<S>> {
  const guard = useGuard();
  const [nonce, setNonce] = useState(0);
  const [settled, setSettled] = useState<Settled<Infer<S>> | null>(null);
  const latest = useRef({ schema, init, options });

  useEffect(() => {
    latest.current = { schema, init, options };
  });

  const key = url === null ? null : `${nonce}\u0000${url}`;

  useEffect(() => {
    if (url === null || key === null) return;
    const controller = new AbortController();
    const { schema: s, init: i, options: o } = latest.current;
    const outer = i?.signal;
    const onOuterAbort = () => controller.abort();
    if (outer) {
      if (outer.aborted) controller.abort();
      else outer.addEventListener("abort", onOuterAbort);
    }
    void load(guard, s, url, key, { ...i, signal: controller.signal }, o).then((next) => {
      if (next && !controller.signal.aborted) setSettled(next);
    });
    return () => {
      outer?.removeEventListener("abort", onOuterAbort);
      controller.abort();
    };
  }, [guard, url, key]);

  const refetch = useCallback(() => setNonce((n) => n + 1), []);

  if (url === null) {
    return { status: "idle", data: undefined, issues: EMPTY, ok: false, error: null, refetch };
  }
  if (settled?.key !== key) {
    // A request is in flight. Keep the last good data only while refetching the same URL.
    const previous = settled?.status === "success" && settled.url === url ? settled : null;
    return previous
      ? {
          status: "loading",
          data: previous.data,
          issues: previous.issues,
          ok: previous.ok,
          error: null,
          refetch,
        }
      : { status: "loading", data: undefined, issues: EMPTY, ok: false, error: null, refetch };
  }
  if (settled.status === "error") {
    return {
      status: "error",
      data: undefined,
      issues: EMPTY,
      ok: false,
      error: settled.error,
      refetch,
    };
  }
  throwOnStrictDrift(
    guard,
    schema,
    settled.issues,
    options?.schemaName ? { schemaName: options.schemaName } : undefined,
  );
  return {
    status: "success",
    data: settled.data,
    issues: settled.issues,
    ok: settled.ok,
    error: null,
    refetch,
  };
}
