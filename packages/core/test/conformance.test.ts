import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { createGuard, type GuardConfig } from "../src";
import { referenceSchemas } from "./reference-schemas";

interface Case {
  name: string;
  schema: keyof typeof referenceSchemas;
  options?: Pick<GuardConfig, "mode" | "reportUnknownKeys" | "coerce">;
  runtimeAliases?: Record<string, string[]>;
  input: unknown;
  expected: { ok: boolean; data: unknown; issueKinds: string[] };
}

const file = fileURLToPath(new URL("../../../conformance/cases.json", import.meta.url));
const { cases } = JSON.parse(readFileSync(file, "utf8")) as { cases: Case[] };

describe("conformance suite", () => {
  it("has at least 40 cases including the three email drift cases", () => {
    expect(cases.length).toBeGreaterThanOrEqual(40);
    for (const key of ["emailAddress", "email_address", "emailaddress"]) {
      const c = cases.find(
        (x) =>
          x.schema === "User" &&
          typeof x.input === "object" &&
          x.input !== null &&
          Object.keys(x.input).join() === `id,${key}`,
      );
      expect(c, key).toBeDefined();
      expect(c?.expected.ok).toBe(true);
      expect((c?.expected.data as { emailAddress: string }).emailAddress).toBe("a@b.com");
    }
  });

  it("has unique case names", () => {
    expect(new Set(cases.map((c) => c.name)).size).toBe(cases.length);
  });

  it.each(cases.map((c) => [c.name, c] as const))("%s", (_name, c) => {
    const guard = createGuard({ mode: "safe", ...c.options });
    if (c.runtimeAliases) guard.registerAliases(c.runtimeAliases);
    const result = guard.safeParse(referenceSchemas[c.schema], c.input);

    expect(result.ok).toBe(c.expected.ok);
    expect(JSON.parse(JSON.stringify(result.data))).toEqual(c.expected.data);
    expect(result.issues.map((i) => i.kind).sort()).toEqual([...c.expected.issueKinds].sort());
  });
});
