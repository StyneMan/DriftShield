// @ts-check
import { afterEach, describe, expect, it, vi } from "vitest";
import { createGuardedLoader, createMockApi, KEY_VARIANTS, loadUserNaive } from "../api.js";

afterEach(() => vi.unstubAllGlobals());

/** A mock API whose clock we control. */
function setup() {
  let t = 0;
  const api = createMockApi({ intervalMs: 3000, now: () => t });
  vi.stubGlobal("fetch", api.fetch);
  return { api, advance: () => (t += 3000) };
}

describe("vanilla example drift scenario", () => {
  it("cycles through the three key variants", async () => {
    const { api, advance } = setup();
    const seen = [];
    for (let i = 0; i < 4; i++) {
      seen.push(Object.keys(await (await api.fetch("/api/user")).json())[2]);
      advance();
    }
    expect(seen).toEqual([...KEY_VARIANTS, KEY_VARIANTS[0]]);
  });

  it("the naive reader crashes once the key drifts", async () => {
    const { api, advance } = setup();
    await expect(loadUserNaive(api.fetch)).resolves.toEqual({
      name: "Ada Lovelace",
      email: "ada@example.com",
    });
    advance();
    await expect(loadUserNaive(api.fetch)).rejects.toThrow(TypeError);
    advance();
    await expect(loadUserNaive(api.fetch)).rejects.toThrow(TypeError);
  });

  it("DriftShield keeps the email for every variant and logs the drift", async () => {
    const { advance } = setup();
    const onDrift = vi.fn();
    const { load, guard } = createGuardedLoader(onDrift);
    const results = [];
    for (let i = 0; i < KEY_VARIANTS.length; i++) {
      results.push(await load());
      advance();
    }
    expect(results.map((r) => r.email)).toEqual(Array(3).fill("ada@example.com"));
    expect(results.every((r) => r.ok)).toBe(true);
    expect(results.map((r) => r.issues.map((i) => i.receivedKey))).toEqual([
      [],
      ["email_address"],
      ["emailaddress"],
    ]);
    expect(onDrift).toHaveBeenCalledTimes(1);
    expect(onDrift.mock.calls[0][1]).toEqual({ schemaName: "User", url: "/api/user" });
    expect(guard.getIssuesSummary().byKind).toEqual({ normalized: 2 });
  });
});
