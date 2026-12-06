import { mount } from "@vue/test-utils";
import { createGuard, type Guard, type GuardConfig } from "driftshield";
import { defineComponent, h, type Component, type Plugin } from "vue";
import { vi } from "vitest";
import { DriftShieldPlugin } from "../src";

export interface PendingCall {
  url: string;
  init: RequestInit | undefined;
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
          init,
          signal,
          respondText,
          respond: (body, status) => respondText(JSON.stringify(body), status),
          fail: reject,
        });
      }),
  );
  return { fn, calls };
}

export function guardWith(config: GuardConfig = {}): Guard {
  return createGuard({ mode: "safe", ...config });
}

/** Mount options that install the plugin with `guard`. */
export function pluginsFor(guard: Guard) {
  return { global: { plugins: [[DriftShieldPlugin, { guard }]] as [Plugin, ...unknown[]][] } };
}

/** Runs `setup` inside a mounted component with the plugin installed; returns its result. */
export function withSetup<T>(setup: () => T, guard: Guard = guardWith()) {
  let result!: T;
  const wrapper = mount(
    defineComponent({
      setup() {
        result = setup();
        return () => h("div");
      },
    }),
    pluginsFor(guard),
  );
  return { result, wrapper };
}

export function mountWith(component: Component, guard: Guard, props?: Record<string, unknown>) {
  return mount(component, { props, ...pluginsFor(guard) });
}
