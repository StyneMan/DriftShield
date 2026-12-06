import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h, nextTick, onErrorCaptured, ref, type PropType } from "vue";
import { d, DriftBoundary, DriftError, useParsed, useSafeFetch } from "../src";
import type { DriftFallbackSlotProps } from "../src";
import { controlledFetch, guardWith, pluginsFor } from "./helpers";

const User = d.object({ id: d.int(), role: d.enum(["admin", "viewer"]) }, { name: "User" });

const UserCard = defineComponent({
  props: { raw: { type: null as unknown as PropType<unknown>, required: true } },
  setup(props) {
    const { data } = useParsed(User, () => props.raw);
    return () => h("p", `user ${data.value.id}`);
  },
});

function plugins(mode: "strict" | "safe" = "strict") {
  return pluginsFor(guardWith({ mode }));
}

const fallback = (p: DriftFallbackSlotProps) =>
  h("button", { onClick: p.reset }, `${p.error.schemaName}: ${p.issues.length} issues`);

beforeEach(() => {
  // Vue warns about errors it routes through errorCaptured; keep test output readable.
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("DriftBoundary", () => {
  it("catches DriftError from a render in strict mode and shows the fallback with issues", async () => {
    const onDrift = vi.fn();
    const wrapper = mount(
      () =>
        h(
          DriftBoundary,
          { onDrift },
          { default: () => h(UserCard, { raw: { id: "x", role: "owner" } }), fallback },
        ),
      plugins(),
    );
    // The boundary switches to the fallback on its next render.
    await nextTick();
    expect(wrapper.get("button").text()).toBe("User: 2 issues");
    const list = wrapper.get("[data-driftshield-issues]").text();
    expect(list).toContain("2 issues in User");
    expect(list).toContain("id invalid");
    expect(list).toContain("role invalid");
    expect(onDrift).toHaveBeenCalledTimes(1);
    expect(onDrift.mock.calls[0]![0]).toBeInstanceOf(DriftError);
  });

  it("renders the default slot when nothing drifts", () => {
    const wrapper = mount(
      () =>
        h(DriftBoundary, null, { default: () => h(UserCard, { raw: { id: 1, role: "admin" } }) }),
      plugins(),
    );
    expect(wrapper.text()).toBe("user 1");
  });

  it("lets other errors propagate (returns false only for DriftError)", () => {
    const outer = vi.fn(() => false as const);
    const Broken = defineComponent({
      setup() {
        return () => {
          throw new Error("boom");
        };
      },
    });
    const Outer = defineComponent({
      setup(_, { slots }) {
        onErrorCaptured(outer);
        return () => slots.default?.();
      },
    });
    const onDrift = vi.fn();
    const wrapper = mount(
      () =>
        h(Outer, null, {
          default: () => h(DriftBoundary, { onDrift }, { default: () => h(Broken), fallback }),
        }),
      plugins(),
    );
    expect(outer).toHaveBeenCalledTimes(1);
    expect((outer.mock.calls[0] as unknown[])[0]).toMatchObject({ message: "boom" });
    expect(onDrift).not.toHaveBeenCalled();
    expect(wrapper.find("button").exists()).toBe(false);
  });

  it("reset() renders the default slot again", async () => {
    const raw = ref<unknown>({ id: "x", role: "admin" });
    const wrapper = mount(
      () =>
        h(
          DriftBoundary,
          { showIssues: false },
          { default: () => h(UserCard, { raw: raw.value }), fallback },
        ),
      plugins(),
    );
    await nextTick();
    expect(wrapper.find("[data-driftshield-issues]").exists()).toBe(false);
    raw.value = { id: 2, role: "admin" };
    await wrapper.get("button").trigger("click");
    expect(wrapper.text()).toBe("user 2");
  });

  it("clears the error when resetKeys change", async () => {
    const raw = ref<unknown>({ id: "bad", role: "admin" });
    const wrapper = mount(
      () =>
        h(
          DriftBoundary,
          { resetKeys: [raw.value] },
          { default: () => h(UserCard, { raw: raw.value }), fallback: () => h("p", "fallback") },
        ),
      plugins(),
    );
    await nextTick();
    expect(wrapper.text()).toContain("fallback");
    raw.value = { id: 3, role: "viewer" };
    await nextTick();
    await nextTick();
    expect(wrapper.text()).toBe("user 3");
  });

  it("catches strict-mode drift from useSafeFetch", async () => {
    const { fn, calls } = controlledFetch();
    const Remote = defineComponent({
      setup() {
        const { data } = useSafeFetch(User, "/u", undefined, { fetch: fn });
        return () => h("p", data.value ? `user ${data.value.id}` : "loading");
      },
    });
    const wrapper = mount(
      () => h(DriftBoundary, null, { default: () => h(Remote), fallback: () => h("p", "drifted") }),
      plugins(),
    );
    calls[0]!.respond({ id: 1, role: "owner" });
    await flushPromises();
    expect(wrapper.text()).toContain("drifted");
  });

  it("does not throw in safe mode: the content keeps rendering", () => {
    const wrapper = mount(
      () =>
        h(DriftBoundary, null, {
          default: () => h(UserCard, { raw: { id: "5", role: "owner" } }),
          fallback: () => h("p", "fallback"),
        }),
      plugins("safe"),
    );
    expect(wrapper.text()).toBe("user 5");
  });
});
