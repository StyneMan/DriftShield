import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { d, useParsed } from "../src";
import { guardWith, wrapperFor } from "./helpers";

const User = d.object({ id: d.int(), emailAddress: d.string() }, { name: "User" });

function setup() {
  const guard = guardWith();
  const spy = vi.spyOn(guard, "safeParse");
  return { guard, spy, wrapper: wrapperFor(guard) };
}

describe("useParsed", () => {
  it("returns data, issues and ok", () => {
    const { wrapper } = setup();
    const { result } = renderHook(() => useParsed(User, { id: "3", email_address: "a@b.c" }), {
      wrapper,
    });
    expect(result.current.ok).toBe(true);
    expect(result.current.data).toEqual({ id: 3, emailAddress: "a@b.c" });
    expect(result.current.issues.map((i) => i.kind).sort()).toEqual(["coerced", "normalized"]);
  });

  it("parses once across re-renders with the same raw and schema", () => {
    const { spy, wrapper } = setup();
    const raw = { id: 1, emailAddress: "x" };
    const { result, rerender } = renderHook(() => useParsed(User, raw), { wrapper });
    const first = result.current;
    rerender();
    rerender();
    expect(spy).toHaveBeenCalledTimes(1);
    expect(result.current).toBe(first);
  });

  it("re-parses when raw changes identity", () => {
    const { spy, wrapper } = setup();
    const { result, rerender } = renderHook(({ raw }) => useParsed(User, raw), {
      wrapper,
      initialProps: { raw: { id: 1, emailAddress: "a" } as unknown },
    });
    rerender({ raw: { id: 2, emailAddress: "b" } });
    expect(spy).toHaveBeenCalledTimes(2);
    expect(result.current.data.id).toBe(2);
  });

  it("re-parses when schema changes identity", () => {
    const { spy, wrapper } = setup();
    const raw = { id: 1, emailAddress: "a" };
    const Other = d.object({ id: d.int() }, { name: "Other" });
    const { rerender } = renderHook(({ schema }) => useParsed(schema, raw), {
      wrapper,
      initialProps: { schema: User as typeof User | typeof Other },
    });
    rerender({ schema: User });
    expect(spy).toHaveBeenCalledTimes(1);
    rerender({ schema: Other });
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it("ignores a new context object with the same values and forwards it to the guard", () => {
    const { spy, wrapper } = setup();
    const raw = { id: 1, emailAddress: "a" };
    const { rerender } = renderHook(() => useParsed(User, raw, { schemaName: "Me" }), { wrapper });
    rerender();
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith(User, raw, { schemaName: "Me" });
  });
});
