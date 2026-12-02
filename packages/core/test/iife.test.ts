import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

const bundle = fileURLToPath(new URL("../dist/index.global.js", import.meta.url));

// The IIFE bundle is a build artefact; CI runs `build` before `test`.
describe.skipIf(!existsSync(bundle))("IIFE build (window.DriftShield)", () => {
  it("exposes the public API on the global object", () => {
    const window: Record<string, unknown> = {};
    runInNewContext(readFileSync(bundle, "utf8"), window);
    const ds = window.DriftShield as typeof import("../src");
    expect(Object.keys(ds).sort()).toEqual(
      [
        "DriftError",
        "createGuard",
        "d",
        "loadRemoteAliases",
        "normalizeKey",
        "resolveKey",
        "safeFetch",
      ].sort(),
    );
    // The VM context has no `process` global, like a browser: default mode must be "safe".
    expect(ds.createGuard().mode).toBe("safe");
    const guard = ds.createGuard({ mode: "safe" });
    const User = ds.d.object({ emailAddress: ds.d.string() });
    expect(guard.safeParse(User, { emailaddress: "a@b.com" }).data).toEqual({
      emailAddress: "a@b.com",
    });
  });
});
