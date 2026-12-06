import { createGuard, type Guard, type GuardConfig } from "driftshield";
import type { ReactNode } from "react";
import { vi } from "vitest";
import { DriftShieldProvider } from "../src";

export interface PendingCall {
  url: string;
  signal: AbortSignal | undefined;
  respond(body: unknown, status?: number): void;
  respondText(text: string, status?: number): void;
  fail(error: unknown): void;
}

/** A fetch mock whose requests resolve only when the test says so. Honours AbortSignal. */
export function controlledFetch() {
  const calls: PendingCall[] = [];
  const fn = vi.fn(
    (input: string, init?: RequestInit) =>
      new Promise<Response>((resolve, reject) => {
        const signal = init?.signal ?? undefined;
        signal?.addEventListener("abort", () =>
          reject(new DOMException("The operation was aborted.", "AbortError")),
        );
        const respondText = (text: string, status = 200) =>
          resolve(new Response(text, { status, headers: { "content-type": "application/json" } }));
        calls.push({
          url: input,
          signal,
          respondText,
          respond: (body, status) => respondText(JSON.stringify(body), status),
          fail: reject,
        });
      }),
  );
  return { fn, calls };
}

export function wrapperFor(guard: Guard) {
  return function Wrapper({ children }: { children?: ReactNode }) {
    return <DriftShieldProvider guard={guard}>{children}</DriftShieldProvider>;
  };
}

export function guardWith(config: GuardConfig = {}): Guard {
  return createGuard({ mode: "safe", ...config });
}
