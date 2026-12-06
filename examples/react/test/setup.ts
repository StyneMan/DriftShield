import { cleanup } from "@testing-library/react";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll } from "vitest";
import { resetDriftLog } from "../src/drift";
import { handlers, resetMockBackend } from "../src/mocks/handlers";

export const server = setupServer(...handlers);

/**
 * jsdom replaces AbortController, but Node's fetch rejects signals that are not its own
 * ("Expected signal to be an instance of AbortSignal"). Browsers do not have this problem.
 * This bridge keeps abort behaviour by rejecting on the jsdom signal instead of passing it on.
 */
function bridgeAbortSignals(): () => void {
  const original = globalThis.fetch;
  globalThis.fetch = (input, init) => {
    const signal = init?.signal;
    if (!signal) return original(input, init);
    const rest: RequestInit = { ...init };
    delete rest.signal;
    return new Promise<Response>((resolve, reject) => {
      const abort = () => reject(new DOMException("The operation was aborted.", "AbortError"));
      if (signal.aborted) return abort();
      signal.addEventListener("abort", abort, { once: true });
      original(input, rest).then(resolve, reject);
    });
  };
  return () => {
    globalThis.fetch = original;
  };
}

let unbridge = () => {};
beforeAll(() => {
  server.listen({ onUnhandledRequest: "error" });
  unbridge = bridgeAbortSignals();
});
afterEach(() => {
  cleanup();
  server.resetHandlers();
  resetMockBackend();
  resetDriftLog();
  window.location.hash = "";
});
afterAll(() => {
  unbridge();
  server.close();
});
