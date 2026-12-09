import { useSyncExternalStore } from "react";

/**
 * A pretend backend, so the example runs without a server. It serves two URLs through
 * `mockFetch`:
 *
 * - PROFILE_URL: the user profile. The email key rotates on every request, and every 4th
 *   response renames it to "mail_addr", which no normalisation can map to "emailAddress".
 * - ALIASES_URL: the remote alias map. It starts empty; `publishAliasFix()` plays the part of
 *   someone editing the JSON on the server.
 */
export const PROFILE_URL = "https://api.example.com/v1/profile";
export const ALIASES_URL = "https://config.example.com/driftshield-aliases.json";

/** The spellings the backend rotates through for the same field. */
export const EMAIL_KEYS = ["emailAddress", "email_address", "emailaddress", "mail_addr"] as const;

/** The fix an operator would publish once onDrift shows "missing emailAddress". */
export const ALIAS_FIX = { "User.emailAddress": ["mail_addr"] };

interface ServerState {
  requests: number;
  lastEmailKey: string | null;
  aliases: Record<string, string[]>;
}

let state: ServerState = { requests: 0, lastEmailKey: null, aliases: {} };
const listeners = new Set<() => void>();

function update(patch: Partial<ServerState>): void {
  state = { ...state, ...patch };
  for (const listener of listeners) listener();
}

/** The n-th profile response (0-based). */
export function profileBody(n: number): Record<string, unknown> {
  return {
    id: 42,
    name: "Ada Lovelace",
    [EMAIL_KEYS[n % EMAIL_KEYS.length]!]: "Ada@Example.com",
  };
}

/** Edits the alias JSON "on the server". The app is not rebuilt or restarted. */
export function publishAliasFix(): void {
  update({ aliases: ALIAS_FIX });
}

export function resetMockServer(): void {
  update({ requests: 0, lastEmailKey: null, aliases: {} });
}

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

let latencyMs = 250;
/** Tests set this to 0. */
export function setLatency(ms: number): void {
  latencyMs = ms;
}

/** A `fetch` for the two mock URLs. Honours AbortSignal like the real one. */
export function mockFetch(url: string, init?: RequestInit): Promise<Response> {
  return new Promise((resolve, reject) => {
    const signal = init?.signal;
    const onAbort = () => {
      const error = new Error("Aborted");
      error.name = "AbortError";
      reject(error);
    };
    if (signal?.aborted) return onAbort();
    signal?.addEventListener("abort", onAbort);

    const respond = () => {
      signal?.removeEventListener("abort", onAbort);
      if (url === ALIASES_URL) return resolve(json(state.aliases));
      if (url === PROFILE_URL) {
        const n = state.requests;
        update({ requests: n + 1, lastEmailKey: EMAIL_KEYS[n % EMAIL_KEYS.length]! });
        return resolve(json(profileBody(n)));
      }
      resolve(new Response("Not found", { status: 404 }));
    };
    if (latencyMs > 0) setTimeout(respond, latencyMs);
    else respond();
  });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useMockServer(): ServerState {
  return useSyncExternalStore(subscribe, () => state);
}
