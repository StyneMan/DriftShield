import { describe, expectTypeOf, it } from "vitest";
import { createGuard, d, type Infer } from "../src";
import { Order, Settings, User } from "./reference-schemas";

/** Type-level helper: the parsed type of a schema value. */
function inferOf<S>(_schema: S): Infer<S> {
  return undefined as never;
}

describe("Infer", () => {
  it("infers primitives", () => {
    expectTypeOf(inferOf(d.string())).toEqualTypeOf<string>();
    expectTypeOf(inferOf(d.number())).toEqualTypeOf<number>();
    expectTypeOf(inferOf(d.int())).toEqualTypeOf<number>();
    expectTypeOf(inferOf(d.boolean())).toEqualTypeOf<boolean>();
    expectTypeOf(inferOf(d.date())).toEqualTypeOf<Date>();
    expectTypeOf(inferOf(d.any())).toEqualTypeOf<unknown>();
  });

  it("optional adds undefined, nullable adds null, default removes undefined", () => {
    expectTypeOf(inferOf(d.string({ optional: true }))).toEqualTypeOf<string | undefined>();
    expectTypeOf(inferOf(d.string({ nullable: true }))).toEqualTypeOf<string | null>();
    expectTypeOf(inferOf(d.int({ optional: true, nullable: true }))).toEqualTypeOf<
      number | null | undefined
    >();
    expectTypeOf(inferOf(d.string({ optional: true, default: "x" }))).toEqualTypeOf<string>();
    expectTypeOf(inferOf(d.string({ nullable: true, default: "x" }))).toEqualTypeOf<
      string | null
    >();
    expectTypeOf(inferOf(d.string({ optional: false }))).toEqualTypeOf<string>();
    expectTypeOf(
      inferOf(d.array(d.int(), { optional: true, transform: (v) => v.slice(0, 3) })),
    ).toEqualTypeOf<number[] | undefined>();
  });

  it("infers enums, literals, unions and custom parsers", () => {
    expectTypeOf(inferOf(d.enum(["admin", "viewer"], { fallback: "viewer" }))).toEqualTypeOf<
      "admin" | "viewer"
    >();
    expectTypeOf(inferOf(d.enum([1, 2]))).toEqualTypeOf<1 | 2>();
    expectTypeOf(inferOf(d.literal(2))).toEqualTypeOf<2>();
    expectTypeOf(inferOf(d.union([d.number(), d.string()]))).toEqualTypeOf<number | string>();
    expectTypeOf(inferOf(d.custom((v) => String(v).length))).toEqualTypeOf<number>();
  });

  it("infers arrays, records and nested objects", () => {
    expectTypeOf<Infer<typeof User>>().toEqualTypeOf<{
      id: number;
      emailAddress: string;
      displayName: string | undefined;
      age: number | null | undefined;
      role: "admin" | "editor" | "viewer";
      active: boolean;
      tags: string[] | undefined;
      createdAt: Date | undefined;
      address: { city: string; zip: string; country: string } | undefined;
    }>();
    expectTypeOf<Infer<typeof Order>["items"]>().toEqualTypeOf<
      { sku: string; qty: number; price: number }[]
    >();
    expectTypeOf<Infer<typeof Settings>>().toEqualTypeOf<{
      version: 2;
      flags: Record<string, boolean>;
      threshold: number | string;
      matrix: number[][] | undefined;
      meta: unknown;
    }>();
  });

  it("flows through guard methods", () => {
    const g = createGuard({ mode: "safe" });
    expectTypeOf(g.parse(User, {})).toEqualTypeOf<Infer<typeof User>>();
    expectTypeOf(g.safeParse(User, {}).data.emailAddress).toEqualTypeOf<string>();
    // @ts-expect-error serialize requires a value of the schema's type
    g.serialize(User, { id: "1" });
  });

  it("types option callbacks from the schema type", () => {
    d.string({ transform: (v) => v.trim(), validate: (v) => v.length > 0 });
    d.int({ validate: (v) => v > 0 });
    // @ts-expect-error default must match the field type
    d.int({ default: "1" });
    // @ts-expect-error fallback must be a declared value
    d.enum(["a", "b"], { fallback: "c" });
  });
});
