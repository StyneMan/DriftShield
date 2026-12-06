import { mount } from "@vue/test-utils";
import { createApp, defineComponent, h, inject } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createGuard,
  d,
  DriftShieldPlugin,
  GuardKey,
  useGuard,
  useParsed,
  useSafeFetch,
} from "../src";

const User = d.object({ id: d.int() }, { name: "User" });

afterEach(() => vi.restoreAllMocks());

function probe(fn: () => unknown) {
  return defineComponent({
    setup() {
      fn();
      return () => h("div");
    },
  });
}

describe("DriftShieldPlugin", () => {
  it("provides the guard passed in, under GuardKey and $driftShield", () => {
    const guard = createGuard({ mode: "safe" });
    let fromUse: unknown;
    let fromInject: unknown;
    const wrapper = mount(
      probe(() => {
        fromUse = useGuard();
        fromInject = inject(GuardKey);
      }),
      { global: { plugins: [[DriftShieldPlugin, { guard }]] } },
    );
    expect(fromUse).toBe(guard);
    expect(fromInject).toBe(guard);
    expect(wrapper.vm.$driftShield).toBe(guard);
  });

  it("creates a guard from config", () => {
    const onDrift = vi.fn();
    const app = createApp({ render: () => null });
    app.use(DriftShieldPlugin, { mode: "report-only", onDrift });
    const guard = app.config.globalProperties.$driftShield;
    expect(guard.mode).toBe("report-only");
    guard.safeParse(User, { id: "1" });
    expect(onDrift).toHaveBeenCalledWith(expect.objectContaining({ kind: "coerced" }), {
      schemaName: "User",
    });
    expect(app.runWithContext(() => useGuard())).toBe(guard);
  });

  it("creates a default guard with no options", () => {
    const app = createApp({ render: () => null });
    app.use(DriftShieldPlugin);
    expect(typeof app.config.globalProperties.$driftShield.safeParse).toBe("function");
  });

  it.each<[string, () => unknown]>([
    ["useGuard", () => useGuard()],
    ["useParsed", () => useParsed(User, {})],
    ["useSafeFetch", () => useSafeFetch(User, null)],
  ])("%s throws a clear error when the plugin is not installed", (_name, fn) => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(() => mount(probe(fn))).toThrow(/no guard found\. Install the plugin/);
  });

  it("useGuard explains when it is called outside setup", () => {
    expect(() => useGuard()).toThrow(/must be called inside setup\(\)/);
  });
});
