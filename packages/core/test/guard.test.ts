import { afterEach, describe, expect, it, vi } from "vitest";
import { createGuard, d, DriftError, type DriftContext, type Issue } from "../src";
import { User } from "./reference-schemas";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("modes", () => {
  it("defaults to strict under NODE_ENV=test and development", () => {
    vi.stubEnv("NODE_ENV", "test");
    expect(createGuard().mode).toBe("strict");
    vi.stubEnv("NODE_ENV", "development");
    expect(createGuard().mode).toBe("strict");
  });

  it("defaults to safe in production and when NODE_ENV is unset", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(createGuard().mode).toBe("safe");
    vi.stubEnv("NODE_ENV", undefined);
    expect(createGuard().mode).toBe("safe");
  });
  // The browser case (no `process` global at all) is covered in iife.test.ts.

  it("safe mode never throws and returns typed empty values", () => {
    const g = createGuard({ mode: "safe" });
    expect(g.parse(User, "garbage")).toEqual({
      id: 0,
      emailAddress: "",
      role: "viewer",
      active: true,
    });
    expect(() => g.parse(User, undefined)).not.toThrow();
  });

  it("strict mode throws DriftError with every issue", () => {
    const g = createGuard({ mode: "strict" });
    let error: unknown;
    try {
      g.parse(User, { id: "1", email_address: "a@b.com", mail: "x" });
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(DriftError);
    const drift = error as DriftError;
    expect(drift.name).toBe("DriftError");
    expect(drift.schemaName).toBe("User");
    expect(drift.issues.map((i) => i.kind)).toEqual(["coerced", "aliased"]);
    expect(drift.message).toContain("coerced at id");
  });

  it("strict mode tolerates aliased-only drift", () => {
    const g = createGuard({ mode: "strict" });
    expect(g.parse(User, { id: 1, mail: "a@b.com" }).emailAddress).toBe("a@b.com");
  });

  it("strict mode throws on normalised keys", () => {
    expect(() =>
      createGuard({ mode: "strict" }).parse(User, { id: 1, email_address: "a" }),
    ).toThrow(DriftError);
  });

  it("strict safeParse still returns a result", () => {
    const r = createGuard({ mode: "strict" }).safeParse(User, { id: "x" });
    expect(r.ok).toBe(false);
    expect(r.issues.length).toBe(2);
  });

  it("report-only keeps raw values that fail coercion", () => {
    const g = createGuard({ mode: "report-only" });
    const r = g.safeParse(d.object({ n: d.int(), tags: d.array(d.string()) }), {
      n: "x",
      tags: [{}],
    });
    expect(r.data).toEqual({ n: "x", tags: [{}] });
    expect(r.ok).toBe(false);
    expect(g.parse(d.int(), "x")).toBe("x");
  });

  it("summarises DriftError messages beyond three issues", () => {
    const issues: Issue[] = Array.from({ length: 5 }, (_, i) => ({
      path: `f${i}`,
      kind: "missing",
      message: "m",
    }));
    expect(new DriftError(issues).message).toBe(
      "API drift in anonymous: missing at f0; missing at f1; missing at f2; +2 more",
    );
  });
});

describe("onDrift", () => {
  it("is called once per unique (schemaName, path, kind)", () => {
    const calls: [Issue, DriftContext][] = [];
    const g = createGuard({ mode: "safe", onDrift: (issue, ctx) => calls.push([issue, ctx]) });
    g.safeParse(User, { id: 1, email_address: "a" });
    g.safeParse(User, { id: 1, email_address: "b" });
    g.safeParse(User, { id: 1, emailaddress: "c" });
    expect(calls).toHaveLength(1);
    expect(calls[0][0]).toMatchObject({ path: "emailAddress", kind: "normalized" });
    expect(calls[0][1]).toEqual({ schemaName: "User" });

    g.safeParse(User, { id: "1", email_address: "a" });
    expect(calls.map(([i]) => i.kind)).toEqual(["normalized", "coerced"]);

    g.safeParse(User, { id: 1, email_address: "a" }, { schemaName: "Profile", url: "/me" });
    expect(calls[2][1]).toEqual({ schemaName: "Profile", url: "/me" });
  });

  it("deduplicates per guard instance", () => {
    const spy = vi.fn();
    createGuard({ mode: "safe", onDrift: spy }).safeParse(User, { id: 1 });
    createGuard({ mode: "safe", onDrift: spy }).safeParse(User, { id: 1 });
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it("swallows errors thrown by onDrift", () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const g = createGuard({
      mode: "safe",
      onDrift: () => {
        throw new Error("reporter down");
      },
    });
    expect(g.safeParse(User, { id: 1 }).ok).toBe(false);
    expect(err).toHaveBeenCalledOnce();
    err.mockRestore();
  });

  it("names anonymous schemas", () => {
    const spy = vi.fn();
    createGuard({ mode: "safe", onDrift: spy }).safeParse(d.int(), "1");
    expect(spy.mock.calls[0][1]).toEqual({ schemaName: "anonymous" });
  });
});

describe("issues", () => {
  it("carry expected, receivedType and messages", () => {
    const r = createGuard({ mode: "safe" }).safeParse(User, { id: [], emailAddress: "a" });
    expect(r.issues[0]).toEqual({
      path: "id",
      kind: "invalid",
      expected: "int",
      receivedType: "array",
      message: "Invalid id: expected int, received array",
    });
  });

  it("reports unknown keys from the guard or the object option", () => {
    const g = createGuard({ mode: "safe", reportUnknownKeys: true });
    const r = g.safeParse(User, {
      id: 1,
      emailAddress: "a",
      extra: 1,
      address: { city: "c", zip: "z", x: 2 },
    });
    expect(r.issues.filter((i) => i.kind === "unknown_key").map((i) => i.path)).toEqual([
      "address.x",
      "extra",
    ]);
    const Strict = d.object({ a: d.int() }, { reportUnknownKeys: true });
    expect(createGuard({ mode: "safe" }).safeParse(Strict, { a: 1, b: 2 }).issues[0]).toMatchObject(
      {
        kind: "unknown_key",
        receivedKey: "b",
      },
    );
    const Quiet = d.object({ a: d.int() }, { reportUnknownKeys: false });
    expect(g.safeParse(Quiet, { a: 1, b: 2 }).issues).toEqual([]);
  });

  it("catches exceptions from hostile input", () => {
    const hostile = new Proxy(
      {},
      {
        ownKeys() {
          throw new Error("trap");
        },
      },
    );
    const r = createGuard({ mode: "safe" }).safeParse(User, hostile);
    expect(r.ok).toBe(false);
    expect(r.data).toEqual({ id: 0, emailAddress: "", role: "viewer", active: true });
    expect(r.issues[r.issues.length - 1].message).toContain("trap");
  });
});

describe("getIssuesSummary", () => {
  it("counts every occurrence, not just reported ones", () => {
    const g = createGuard({ mode: "safe" });
    g.safeParse(User, { id: 1, email_address: "a" });
    g.safeParse(User, { id: 1, email_address: "a" });
    g.safeParse(User, { id: "1" });
    const s = g.getIssuesSummary();
    expect(s.total).toBe(4);
    expect(s.byKind).toEqual({ normalized: 2, coerced: 1, missing: 1 });
    expect(s.entries[0]).toEqual({
      schemaName: "User",
      path: "emailAddress",
      kind: "normalized",
      count: 2,
      lastMessage: 'Read emailAddress from key "email_address" (normalized)',
    });
  });

  it("returns copies", () => {
    const g = createGuard({ mode: "safe" });
    g.safeParse(User, { id: 1 });
    g.getIssuesSummary().entries[0].count = 99;
    expect(g.getIssuesSummary().entries[0].count).toBe(1);
  });
});
