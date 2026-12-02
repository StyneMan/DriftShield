import { describe, expect, it } from "vitest";
import { createGuard, d, type Schema } from "../src";

const guard = createGuard({ mode: "safe" });
const run = (schema: Schema, input: unknown) => guard.safeParse(schema, input);
const kinds = (schema: Schema, input: unknown) => run(schema, input).issues.map((i) => i.kind);

describe("string", () => {
  it("accepts strings", () => expect(run(d.string(), "x")).toMatchObject({ ok: true, data: "x" }));
  it("coerces numbers and booleans", () => {
    expect(run(d.string(), 12.5).data).toBe("12.5");
    expect(run(d.string(), false).data).toBe("false");
    expect(kinds(d.string(), 1)).toEqual(["coerced"]);
  });
  it("rejects objects and arrays", () => {
    expect(run(d.string(), {})).toMatchObject({ ok: false, data: "" });
    expect(run(d.string(), ["a"])).toMatchObject({ ok: false, data: "" });
  });
  it("does not coerce when coerce is false", () => {
    expect(run(d.string({ coerce: false }), 1)).toMatchObject({ ok: false, data: "" });
  });
});

describe("number and int", () => {
  it("coerces numeric strings", () => {
    expect(run(d.number(), "12").data).toBe(12);
    expect(run(d.number(), "12.5").data).toBe(12.5);
    expect(run(d.number(), " 7 ").data).toBe(7);
    expect(run(d.number(), "-1e3").data).toBe(-1000);
    expect(kinds(d.number(), "12")).toEqual(["coerced"]);
  });
  it("does not coerce booleans, empty strings, hex or Infinity", () => {
    for (const v of [true, "", "0x10", "Infinity", "1,5", "12abc"]) {
      expect(run(d.number(), v)).toMatchObject({ ok: false, data: 0 });
    }
  });
  it("treats NaN as invalid", () => {
    expect(run(d.number(), NaN)).toMatchObject({ ok: false, data: 0 });
    expect(kinds(d.number(), NaN)).toEqual(["invalid"]);
  });
  it("int requires a whole number", () => {
    expect(run(d.int(), "4").data).toBe(4);
    expect(run(d.int(), "4.0").data).toBe(4);
    expect(run(d.int(), 4.2)).toMatchObject({ ok: false, data: 0 });
  });
  it("respects guard-level coerce: false", () => {
    const strict = createGuard({ mode: "safe", coerce: false });
    expect(strict.safeParse(d.number(), "1").ok).toBe(false);
    expect(strict.safeParse(d.number({ coerce: true }), "1").data).toBe(1);
  });
});

describe("boolean", () => {
  it.each([
    ["true", true],
    ["FALSE", false],
    [" yes ", true],
    ["No", false],
    [1, true],
    [0, false],
    ["1", true],
    ["0", false],
  ])("coerces %j", (input, expected) => {
    expect(run(d.boolean(), input)).toMatchObject({ ok: true, data: expected });
    expect(kinds(d.boolean(), input)).toEqual(["coerced"]);
  });
  it("rejects other values", () => {
    for (const v of [2, "on", {}, []]) expect(run(d.boolean(), v)).toMatchObject({ ok: false });
  });
});

describe("date", () => {
  const iso = (s: Schema, v: unknown) => (run(s, v).data as Date).toISOString();
  it("parses ISO-8601 variants as UTC", () => {
    expect(iso(d.date(), "2024-01-15T10:30:00Z")).toBe("2024-01-15T10:30:00.000Z");
    expect(iso(d.date(), "2024-01-15T10:30:00")).toBe("2024-01-15T10:30:00.000Z");
    expect(iso(d.date(), "2024-01-15T10:30")).toBe("2024-01-15T10:30:00.000Z");
    expect(iso(d.date(), "2024-01-15T12:30:00+0200")).toBe("2024-01-15T10:30:00.000Z");
    expect(iso(d.date(), "2024-01-15T09:30:00-01")).toBe("2024-01-15T10:30:00.000Z");
    expect(iso(d.date(), "2024-01-15T10:30:00.5Z")).toBe("2024-01-15T10:30:00.500Z");
    expect(iso(d.date(), "0099-01-01")).toBe("0099-01-01T00:00:00.000Z");
    expect(kinds(d.date(), "2024-01-15")).toEqual([]);
  });
  it("coerces epoch milliseconds and seconds", () => {
    expect(iso(d.date(), 1705314600000)).toBe("2024-01-15T10:30:00.000Z");
    expect(iso(d.date(), 1705314600)).toBe("2024-01-15T10:30:00.000Z");
    expect(kinds(d.date(), 1705314600)).toEqual(["coerced"]);
  });
  it("copies Date inputs", () => {
    const input = new Date(5);
    const out = run(d.date(), input).data as Date;
    expect(out).not.toBe(input);
    expect(out.getTime()).toBe(5);
  });
  it("rejects invalid dates", () => {
    for (const v of ["2024-13-01", "2024-02-30", "2024-01-01T25:00", "yesterday", new Date(NaN)]) {
      expect(run(d.date(), v).ok).toBe(false);
    }
    expect(iso(d.date(), "nope")).toBe("1970-01-01T00:00:00.000Z");
    expect(run(d.date({ coerce: false }), 1705314600).ok).toBe(false);
  });
});

describe("enum", () => {
  const Role = d.enum(["admin", "viewer"]);
  it("matches case-insensitively", () => {
    expect(run(Role, "Admin")).toMatchObject({ ok: true, data: "admin" });
    expect(kinds(Role, "Admin")).toEqual(["coerced"]);
  });
  it("uses the fallback for unknown values without failing", () => {
    const r = run(d.enum(["a", "b"], { fallback: "b" }), "zzz");
    expect(r).toMatchObject({ ok: true, data: "b" });
    expect(r.issues[0]).toMatchObject({ kind: "invalid", path: "" });
  });
  it("is invalid without a fallback and empties to the first value", () => {
    expect(run(Role, "root")).toMatchObject({ ok: false, data: "admin" });
  });
  it("matches numeric enums from strings", () => {
    expect(run(d.enum([1, 2]), "2").data).toBe(2);
  });
});

describe("literal", () => {
  it("accepts the exact value", () => expect(run(d.literal("v1"), "v1").data).toBe("v1"));
  it("coerces matching primitives", () => {
    expect(run(d.literal(2), "2").data).toBe(2);
    expect(run(d.literal(true), "true").data).toBe(true);
    expect(run(d.literal("1"), 1).data).toBe("1");
  });
  it("rejects other values", () => {
    expect(run(d.literal(true), false)).toMatchObject({ ok: false, data: true });
    expect(run(d.literal("a"), "b").ok).toBe(false);
  });
  it("supports a null literal", () => {
    expect(run(d.literal(null), null)).toMatchObject({ ok: true, data: null });
    expect(run(d.literal(null), "null").ok).toBe(false);
  });
});

describe("array", () => {
  it("parses items with indexed paths", () => {
    const r = run(d.array(d.int()), [1, "x", 3]);
    expect(r.data).toEqual([1, 0, 3]);
    expect(r.issues[0]).toMatchObject({ kind: "invalid", path: "[1]" });
  });
  it("wraps a single value", () => expect(run(d.array(d.int()), 5).data).toEqual([5]));
  it("turns null into [] without a default", () => {
    expect(run(d.array(d.int()), null)).toMatchObject({ ok: true, data: [] });
  });
  it("uses the default for null when one is given", () => {
    expect(run(d.array(d.int(), { default: [9] }), null).data).toEqual([9]);
  });
  it("does not wrap when coerce is false", () => {
    expect(run(d.array(d.int(), { coerce: false }), 5).ok).toBe(false);
  });
  it("fills holes in sparse arrays", () => {
    // eslint-disable-next-line no-sparse-arrays
    expect(run(d.array(d.int({ default: 0 })), [1, , 3]).data).toEqual([1, 0, 3]);
  });
});

describe("record", () => {
  it("parses every value", () => {
    const r = run(d.record(d.number()), { a: "1", b: 2 });
    expect(r.data).toEqual({ a: 1, b: 2 });
    expect(r.issues[0]).toMatchObject({ path: "a", kind: "coerced" });
  });
  it("rejects non-objects", () =>
    expect(run(d.record(d.number()), [1])).toMatchObject({ ok: false, data: {} }));
  it("keeps a __proto__ key as data without polluting prototypes", () => {
    const out = run(d.record(d.number()), JSON.parse('{"__proto__": 1}')).data as object;
    expect(Object.getPrototypeOf(out)).toBe(Object.prototype);
    expect(Object.keys(out)).toEqual(["__proto__"]);
  });
});

describe("union", () => {
  const U = d.union([d.number(), d.boolean()]);
  it("prefers an exact match", () => {
    expect(run(U, true)).toMatchObject({ data: true, issues: [] });
  });
  it("falls back to the first coercible member", () => {
    expect(run(U, "3")).toMatchObject({ data: 3 });
    expect(kinds(U, "3")).toEqual(["coerced"]);
  });
  it("is invalid when nothing matches", () => {
    expect(run(U, "nope")).toMatchObject({ ok: false, data: 0 });
    expect(kinds(U, "nope")).toEqual(["invalid"]);
  });
  it("chooses between object shapes", () => {
    const Shape = d.union([
      d.object({ r: d.number() }),
      d.object({ w: d.number(), h: d.number() }),
    ]);
    expect(run(Shape, { w: 1, h: 2 }).data).toEqual({ w: 1, h: 2 });
  });
});

describe("any and custom", () => {
  it("any accepts everything except missing", () => {
    expect(run(d.any(), null)).toMatchObject({ ok: true, data: null });
    expect(run(d.any(), undefined)).toMatchObject({ ok: false, data: null });
  });
  it("custom uses the parser and treats a throw as invalid", () => {
    const Upper = d.custom((v) => {
      if (typeof v !== "string") throw new Error("needs string");
      return v.toUpperCase();
    });
    expect(run(Upper, "ab").data).toBe("AB");
    const r = run(Upper, 1);
    expect(r).toMatchObject({ ok: false, data: null });
    expect(r.issues[0].message).toContain("needs string");
  });
});

describe("field options", () => {
  it("transform runs after conversion", () => {
    expect(run(d.string({ transform: (s) => s.trim() }), "  x ").data).toBe("x");
  });
  it("a throwing transform marks the value invalid", () => {
    const S = d.string({
      transform: () => {
        throw new Error("boom");
      },
    });
    expect(run(S, "x").issues[0].message).toContain("boom");
  });
  it("validate false marks the value invalid and uses the default", () => {
    const Port = d.int({ validate: (n) => n > 0 && n < 65536, default: 80 });
    expect(run(Port, 70000)).toMatchObject({ ok: true, data: 80 });
    expect(kinds(Port, 70000)).toEqual(["invalid"]);
  });
  it("a throwing validate marks the value invalid", () => {
    const S = d.string({
      validate: () => {
        throw new Error("bad");
      },
    });
    expect(run(S, "x").ok).toBe(false);
  });
  it("defaults are cloned per result", () => {
    const S = d.object({ list: d.array(d.int(), { default: [1] }) });
    const a = run(S, {}).data as { list: number[] };
    a.list.push(2);
    expect((run(S, {}).data as { list: number[] }).list).toEqual([1]);
  });
  it("nullable returns null for invalid required values", () => {
    expect(run(d.string({ nullable: true }), {})).toMatchObject({ ok: false, data: null });
  });
  it("optional missing values produce no issue", () => {
    expect(run(d.object({ a: d.int({ optional: true }) }), {})).toEqual({
      ok: true,
      data: {},
      issues: [],
    });
  });
});

describe("objects", () => {
  it("never mutates the input", () => {
    const input = { id: "1", nested: { email_address: "a@b.com" } };
    const snapshot = JSON.stringify(input);
    const S = d.object({ id: d.int(), nested: d.object({ emailAddress: d.string() }) });
    const out = run(S, input).data;
    expect(JSON.stringify(input)).toBe(snapshot);
    expect(out).toEqual({ id: 1, nested: { emailAddress: "a@b.com" } });
  });
  it("reports a cycle through arrays instead of recursing forever", () => {
    const loop: unknown[] = [];
    loop.push(loop);
    const r = run(d.array(d.array(d.int())), loop);
    expect(r).toMatchObject({ ok: false, data: [[]] });
    expect(r.issues).toEqual([
      expect.objectContaining({
        kind: "invalid",
        path: "[0]",
        message: expect.stringContaining("cyclic"),
      }),
    ]);
  });
  it("reports a cycle through objects", () => {
    type T = { self?: T };
    const S = d.object({ self: d.object({ self: d.any({ optional: true }) }) });
    const cyc: T = {};
    cyc.self = cyc;
    const r = run(S, cyc);
    expect(r).toMatchObject({ ok: false, data: { self: {} } });
    expect(r.issues).toEqual([
      expect.objectContaining({
        kind: "invalid",
        path: "self",
        message: expect.stringContaining("cyclic"),
      }),
    ]);
  });
  it("allows the same object to appear twice without a cycle", () => {
    const shared = { n: 1 };
    const S = d.object({ a: d.object({ n: d.int() }), b: d.object({ n: d.int() }) });
    expect(run(S, { a: shared, b: shared })).toMatchObject({
      ok: true,
      data: { a: { n: 1 }, b: { n: 1 } },
    });
  });
  it("builds paths with dots and brackets", () => {
    const S = d.object({ user: d.object({ roles: d.array(d.enum(["a"])) }) });
    expect(run(S, { user: { roles: ["a", "a", "x"] } }).issues[0].path).toBe("user.roles[2]");
  });
  it("empties nested objects field by field", () => {
    const S = d.object({ profile: d.object({ name: d.string(), tags: d.array(d.string()) }) });
    expect(run(S, {}).data).toEqual({ profile: { name: "", tags: [] } });
  });
});
