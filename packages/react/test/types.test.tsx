import { renderHook } from "@testing-library/react";
import { describe, expectTypeOf, it } from "vitest";
import {
  d,
  useParsed,
  useSafeFetch,
  type DriftFallbackProps,
  type Infer,
  type Issue,
  type SafeFetchError,
} from "../src";
import { guardSelect, useSafeQuery } from "../src/query";
import { guardWith, wrapperFor } from "./helpers";

const User = d.object(
  {
    id: d.int(),
    emailAddress: d.string(),
    nickname: d.string({ optional: true }),
    role: d.enum(["admin", "viewer"], { fallback: "viewer" }),
  },
  { name: "User" },
);
type User = {
  id: number;
  emailAddress: string;
  nickname: string | undefined;
  role: "admin" | "viewer";
};

// These assertions are checked by `tsc` (pnpm typecheck); the runtime part only renders hooks.
describe("type inference", () => {
  it("useParsed infers data from the schema", () => {
    const { result } = renderHook(() => useParsed(User, {}), { wrapper: wrapperFor(guardWith()) });
    expectTypeOf(result.current.data).toEqualTypeOf<Infer<typeof User>>();
    expectTypeOf(result.current.data.role).toEqualTypeOf<"admin" | "viewer">();
    expectTypeOf(result.current.issues).toEqualTypeOf<Issue[]>();
    expectTypeOf(result.current.ok).toEqualTypeOf<boolean>();
  });

  it("useSafeFetch narrows data and error on status", () => {
    const { result } = renderHook(() => useSafeFetch(User, null), {
      wrapper: wrapperFor(guardWith()),
    });
    const r = result.current;
    expectTypeOf(r.data).toEqualTypeOf<User | undefined>();
    if (r.status === "success") {
      expectTypeOf(r.data).toEqualTypeOf<User>();
      expectTypeOf(r.error).toEqualTypeOf<null>();
    }
    if (r.status === "error") {
      expectTypeOf(r.data).toEqualTypeOf<undefined>();
      expectTypeOf(r.error).toEqualTypeOf<SafeFetchError>();
    }
    expectTypeOf(r.refetch).toEqualTypeOf<() => void>();
    expectTypeOf(r.status).toEqualTypeOf<"idle" | "loading" | "success" | "error">();
  });

  it("guardSelect and useSafeQuery infer data", () => {
    const select = guardSelect(guardWith(), User);
    expectTypeOf(select).returns.toEqualTypeOf<User>();
    type Result = ReturnType<typeof useSafeQuery<typeof User>>;
    expectTypeOf<Result["data"]>().toEqualTypeOf<User | undefined>();
    expectTypeOf<Result["issues"]>().toEqualTypeOf<Issue[]>();
    expectTypeOf<Result["error"]>().toEqualTypeOf<Error | null>();
  });

  it("DriftFallbackProps exposes typed issues", () => {
    expectTypeOf<DriftFallbackProps["issues"]>().toEqualTypeOf<Issue[]>();
  });
});
