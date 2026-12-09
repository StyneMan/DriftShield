import { internals, schemaNameOf, type Guard } from "./guard";
import { emptyOf } from "./parse";
import type { DriftContext, Infer, Issue, ParseResult, Schema } from "./types";
import { errorMessage, isObject } from "./util";

/** Result of `safeFetch`. `response` is null when the request itself failed. */
export interface FetchResult<T> extends ParseResult<T> {
  response: Response | null;
}

/** Result of `loadRemoteAliases`. */
export interface RemoteAliasesResult {
  ok: boolean;
  /** Number of `"Schema.field"` entries registered. */
  registered: number;
  issues: Issue[];
}

function urlOf(input: string | URL | Request): string {
  if (typeof input === "string") return input;
  // `URL` may be absent on minimal JavaScript runtimes; `instanceof` on a missing global throws.
  if (typeof URL !== "undefined" && input instanceof URL) return input.href;
  return "url" in input ? input.url : String(input);
}

function report(guard: Guard, issues: Issue[], context: DriftContext): void {
  internals.get(guard)?.report(issues, context);
}

async function fetchText(
  input: string | URL | Request,
  init: RequestInit | undefined,
): Promise<{ response: Response | null; text?: string; issue?: Issue }> {
  let response: Response;
  try {
    response = await fetch(input, init);
  } catch (e) {
    return {
      response: null,
      issue: {
        path: "",
        kind: "invalid",
        expected: "response",
        message: `Request failed: ${errorMessage(e)}`,
      },
    };
  }
  if (!response.ok) {
    return {
      response,
      issue: {
        path: "",
        kind: "invalid",
        expected: "2xx response",
        receivedType: `http ${response.status}`,
        message: `HTTP ${response.status} from ${urlOf(input)}`,
      },
    };
  }
  try {
    return { response, text: await response.text() };
  } catch (e) {
    return {
      response,
      issue: {
        path: "",
        kind: "invalid",
        expected: "response body",
        message: `Could not read body: ${errorMessage(e)}`,
      },
    };
  }
}

function parseJson(text: string): { value?: unknown; issue?: Issue } {
  try {
    return { value: JSON.parse(text) };
  } catch (e) {
    return {
      issue: {
        path: "",
        kind: "invalid",
        expected: "JSON body",
        receivedType: "text",
        message: `Invalid JSON: ${errorMessage(e)}`,
      },
    };
  }
}

/**
 * Fetches `input` with the global `fetch`, parses the JSON body with `guard.safeParse` and
 * forwards `{ url }` to `onDrift`. Network errors, non-2xx statuses and invalid JSON become
 * "invalid" issues with typed empty data. Never throws.
 */
export async function safeFetch<S extends Schema>(
  guard: Guard,
  schema: S,
  input: string | URL | Request,
  init?: RequestInit,
): Promise<FetchResult<Infer<S>>> {
  const context = { schemaName: schemaNameOf(schema), url: urlOf(input) };
  const res = await fetchText(input, init);
  const json = res.text === undefined ? undefined : parseJson(res.text);
  const issue = res.issue ?? json?.issue;
  if (issue || !json) {
    const issues = issue ? [issue] : [];
    report(guard, issues, context);
    return { ok: false, data: emptyOf(schema) as Infer<S>, issues, response: res.response };
  }
  return { ...guard.safeParse(schema, json.value, context), response: res.response };
}

/**
 * Fetches a JSON map like `{ "User.emailAddress": ["mail_addr"] }` and registers it on
 * `guard`. Malformed entries are skipped and reported. Failures are reported, never thrown.
 */
export async function loadRemoteAliases(
  guard: Guard,
  url: string | URL,
  init?: RequestInit,
): Promise<RemoteAliasesResult> {
  const context = { schemaName: "RemoteAliases", url: urlOf(url) };
  const res = await fetchText(url, init);
  const json = res.text === undefined ? undefined : parseJson(res.text);
  const issues: Issue[] = [];
  const valid: Record<string, string[]> = {};
  const fail = res.issue ?? json?.issue;

  if (fail) {
    issues.push(fail);
  } else if (!isObject(json?.value)) {
    issues.push({
      path: "",
      kind: "invalid",
      expected: "object",
      message: "Remote aliases must be a JSON object",
    });
  } else {
    for (const [key, list] of Object.entries(json.value)) {
      if (Array.isArray(list) && list.every((a) => typeof a === "string")) {
        valid[key] = list;
      } else {
        issues.push({
          path: key,
          kind: "invalid",
          expected: "string[]",
          message: `Ignored remote alias "${key}": expected an array of strings`,
        });
      }
    }
    guard.registerAliases(valid);
  }
  report(guard, issues, context);
  return { ok: issues.length === 0, registered: Object.keys(valid).length, issues };
}
