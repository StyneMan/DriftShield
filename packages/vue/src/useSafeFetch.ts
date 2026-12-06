import type { Guard, Infer, Issue, ParseContext, Schema } from "driftshield";
import {
  ref,
  shallowRef,
  toValue,
  watch,
  type MaybeRefOrGetter,
  type Ref,
  type ShallowRef,
} from "vue";
import { useGuard } from "./plugin";
import { strictDriftError } from "./strict";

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

/** Reactive state of a `useSafeFetch` call. */
export interface UseSafeFetchReturn<T> {
  /** Parsed body. `undefined` while idle, on error, and while loading a new URL. */
  data: Readonly<Ref<T | undefined>>;
  issues: Readonly<Ref<Issue[]>>;
  ok: Readonly<Ref<boolean>>;
  error: Readonly<Ref<SafeFetchError | null>>;
  status: Readonly<Ref<SafeFetchStatus>>;
  /** Starts a new request for the current URL, aborting any request in flight. */
  refetch: () => void;
}

type Outcome = { raw: unknown } | { error: SafeFetchError };

function messageOf(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

async function request(
  fetchImpl: NonNullable<SafeFetchOptions["fetch"]>,
  url: string,
  init: RequestInit,
): Promise<Outcome> {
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

/** Aborts `controller` when `outer` aborts. Returns a function that detaches the listener. */
function follow(outer: AbortSignal | null | undefined, controller: AbortController): () => void {
  if (!outer) return () => {};
  if (outer.aborted) {
    controller.abort();
    return () => {};
  }
  const abort = () => controller.abort();
  outer.addEventListener("abort", abort);
  return () => outer.removeEventListener("abort", abort);
}

/**
 * Fetches JSON from `url` and parses it with the plugin's guard.
 *
 * - `url` can be a string, a ref or a getter; it is watched. `null` means idle.
 * - Changing the URL, calling `refetch()` or disposing the scope (unmount) aborts the request in
 *   flight, and its result is dropped.
 * - Network failures, non-2xx statuses and invalid JSON set `status` to "error" and `error`.
 *   Nothing is thrown into the render.
 * - Drift is reported in `issues`. In strict mode the state is still set, and a `DriftError` is
 *   raised through Vue's error handling (`onErrorCaptured`, so `<DriftBoundary>` catches it).
 * - `init` (a value, ref or getter) and `options` are read when a request starts; changing them
 *   alone does not refetch.
 */
export function useSafeFetch<S extends Schema>(
  schema: S,
  url: MaybeRefOrGetter<string | null>,
  init?: MaybeRefOrGetter<RequestInit | undefined>,
  options?: SafeFetchOptions,
): UseSafeFetchReturn<Infer<S>> {
  const guard: Guard = useGuard();
  const data: ShallowRef<Infer<S> | undefined> = shallowRef();
  const issues = shallowRef<Issue[]>([]);
  const ok = ref(false);
  const error = shallowRef<SafeFetchError | null>(null);
  const status = ref<SafeFetchStatus>("idle");
  const nonce = ref(0);
  let loadedUrl: string | null = null;

  watch(
    [() => toValue(url), nonce],
    async ([currentUrl], _previous, onCleanup) => {
      if (currentUrl === null) {
        loadedUrl = null;
        data.value = undefined;
        issues.value = [];
        ok.value = false;
        error.value = null;
        status.value = "idle";
        return;
      }

      const controller = new AbortController();
      const requestInit = toValue(init);
      const detach = follow(requestInit?.signal, controller);
      // Runs on URL change, refetch, and when the component's scope is disposed.
      onCleanup(() => {
        detach();
        controller.abort();
      });

      // Keep the last data only while refetching the same URL.
      if (loadedUrl !== currentUrl) {
        data.value = undefined;
        issues.value = [];
        ok.value = false;
      }
      error.value = null;
      status.value = "loading";

      const fetchImpl = options?.fetch ?? ((input: string, i?: RequestInit) => fetch(input, i));
      const outcome = await request(fetchImpl, currentUrl, {
        ...requestInit,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      detach();

      if ("error" in outcome) {
        loadedUrl = null;
        data.value = undefined;
        issues.value = [];
        ok.value = false;
        error.value = outcome.error;
        status.value = "error";
        return;
      }

      const context: ParseContext = { url: currentUrl };
      if (options?.schemaName !== undefined) context.schemaName = options.schemaName;
      const parsed = guard.safeParse(schema, outcome.raw, context);
      loadedUrl = currentUrl;
      data.value = parsed.data;
      issues.value = parsed.issues;
      ok.value = parsed.ok;
      status.value = "success";

      // Rejecting the watcher callback routes the error through onErrorCaptured / errorHandler.
      const drift = strictDriftError(guard, schema, parsed.issues, context);
      if (drift) throw drift;
    },
    { immediate: true },
  );

  return {
    data,
    issues,
    ok,
    error,
    status,
    refetch: () => {
      nonce.value++;
    },
  };
}
