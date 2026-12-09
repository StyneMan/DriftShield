import { createGuard, type Guard, type GuardConfig } from "../src";

/** A minimal fetch Response: what RemoteAliases and useSafeFetch read. */
export function response(body: unknown, status = 200): Response {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    text: () => Promise.resolve(text),
  } as Response;
}

export interface PendingCall {
  url: string;
  signal: AbortSignal | undefined;
  /** Resolves with JSON (or a raw string body). */
  respond(body: unknown, status?: number): Promise<void>;
  fail(error: unknown): Promise<void>;
}

/** A fetch mock whose requests resolve only when the test says so. Honours AbortSignal. */
export function controlledFetch() {
  const calls: PendingCall[] = [];
  const fn = jest.fn(
    (url: string, init?: RequestInit) =>
      new Promise<Response>((resolve, reject) => {
        const signal = init?.signal ?? undefined;
        signal?.addEventListener("abort", () => {
          const error = new Error("Aborted");
          error.name = "AbortError";
          reject(error);
        });
        calls.push({
          url,
          signal,
          respond: async (body, status) => {
            resolve(response(body, status));
            await flush();
          },
          fail: async (error) => {
            reject(error);
            await flush();
          },
        });
      }),
  );
  return { fn, calls };
}

/** Lets pending promise chains run. */
export async function flush(): Promise<void> {
  for (let i = 0; i < 50; i++) await Promise.resolve();
}

export function guardWith(config: GuardConfig = {}): Guard {
  return createGuard({ mode: "safe", ...config });
}
