import { describe, expectTypeOf, it } from "vitest";
import type { ComputedRef, Ref } from "vue";
import {
  d,
  useParsed,
  useSafeFetch,
  type DriftFallbackSlotProps,
  type Guard,
  type Infer,
  type Issue,
  type SafeFetchError,
  type SafeFetchStatus,
} from "../src";
import { withSetup } from "./helpers";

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

// Checked by `vue-tsc` (pnpm typecheck); the runtime part only runs the composables.
describe("type inference", () => {
  it("useParsed returns computed refs typed from the schema", () => {
    const { result } = withSetup(() => useParsed(User, {}));
    expectTypeOf(result.data).toEqualTypeOf<ComputedRef<User>>();
    expectTypeOf(result.data.value).toEqualTypeOf<Infer<typeof User>>();
    expectTypeOf(result.issues).toEqualTypeOf<ComputedRef<Issue[]>>();
    expectTypeOf(result.ok).toEqualTypeOf<ComputedRef<boolean>>();
  });

  it("useSafeFetch returns readonly refs typed from the schema", () => {
    const { result } = withSetup(() => useSafeFetch(User, null));
    expectTypeOf(result.data).toEqualTypeOf<Readonly<Ref<User | undefined>>>();
    expectTypeOf(result.data.value).toEqualTypeOf<User | undefined>();
    expectTypeOf(result.error.value).toEqualTypeOf<SafeFetchError | null>();
    expectTypeOf(result.status.value).toEqualTypeOf<SafeFetchStatus>();
    expectTypeOf(result.refetch).toEqualTypeOf<() => void>();
    // @ts-expect-error the refs are read-only
    result.data.value = undefined;
  });

  it("$driftShield is typed on component instances", () => {
    expectTypeOf<import("vue").ComponentCustomProperties["$driftShield"]>().toEqualTypeOf<Guard>();
  });

  it("the fallback slot exposes typed issues", () => {
    expectTypeOf<DriftFallbackSlotProps["issues"]>().toEqualTypeOf<Issue[]>();
  });
});
