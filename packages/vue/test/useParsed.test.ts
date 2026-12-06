import { describe, expect, it, vi } from "vitest";
import { nextTick, reactive, ref } from "vue";
import { d, DriftError, useParsed } from "../src";
import { guardWith, withSetup } from "./helpers";

const User = d.object({ id: d.int(), emailAddress: d.string() }, { name: "User" });

describe("useParsed", () => {
  it("parses a plain value into computed refs", () => {
    const { result } = withSetup(() => useParsed(User, { id: "3", email_address: "a@b.c" }));
    expect(result.data.value).toEqual({ id: 3, emailAddress: "a@b.c" });
    expect(result.ok.value).toBe(true);
    expect(result.issues.value.map((i) => i.kind).sort()).toEqual(["coerced", "normalized"]);
  });

  it("re-parses when a ref source changes, and only then", async () => {
    const guard = guardWith();
    const spy = vi.spyOn(guard, "safeParse");
    const source = ref<unknown>({ id: 1, emailAddress: "a" });
    const unrelated = ref(0);
    const { result } = withSetup(() => useParsed(User, source), guard);

    expect(result.data.value.id).toBe(1);
    expect(result.issues.value).toEqual([]);
    expect(result.ok.value).toBe(true);
    expect(spy).toHaveBeenCalledTimes(1);

    unrelated.value++;
    await nextTick();
    expect(result.data.value.id).toBe(1);
    expect(spy).toHaveBeenCalledTimes(1);

    source.value = { id: "2", emailAddress: "b" };
    expect(result.data.value).toEqual({ id: 2, emailAddress: "b" });
    expect(result.issues.value[0]?.kind).toBe("coerced");
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it("tracks a getter source, including nested reactive changes", () => {
    const guard = guardWith();
    const spy = vi.spyOn(guard, "safeParse");
    const state = reactive({ user: { id: 1, emailAddress: "a" } as Record<string, unknown> });
    const { result } = withSetup(() => useParsed(User, () => state.user), guard);

    expect(result.data.value.emailAddress).toBe("a");
    state.user.emailAddress = "b";
    expect(result.data.value.emailAddress).toBe("b");
    state.user = { id: 5, email_address: "c" };
    expect(result.data.value).toEqual({ id: 5, emailAddress: "c" });
    expect(spy).toHaveBeenCalledTimes(3);
  });

  it("forwards context to the guard", () => {
    const guard = guardWith();
    const spy = vi.spyOn(guard, "safeParse");
    const raw = { id: 1, emailAddress: "a" };
    const { result } = withSetup(() => useParsed(User, raw, { schemaName: "Me" }), guard);
    void result.data.value;
    expect(spy).toHaveBeenCalledWith(User, raw, { schemaName: "Me" });
  });

  it("in strict mode, reading data throws DriftError while issues and ok stay readable", () => {
    const { result } = withSetup(
      () => useParsed(User, { id: "x", emailAddress: "a" }),
      guardWith({ mode: "strict" }),
    );
    expect(() => result.data.value).toThrow(DriftError);
    expect(result.ok.value).toBe(false);
    expect(result.issues.value[0]).toMatchObject({ kind: "invalid", path: "id" });
  });
});
