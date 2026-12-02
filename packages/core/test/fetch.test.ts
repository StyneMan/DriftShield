import { afterEach, describe, expect, it, vi } from "vitest";
import { createGuard, d, loadRemoteAliases, safeFetch } from "../src";

const User = d.object({ id: d.int(), emailAddress: d.string() }, { name: "User" });

function mockFetch(body: string, init: ResponseInit = { status: 200 }) {
  const fn = vi.fn(async () => new Response(body, init));
  vi.stubGlobal("fetch", fn);
  return fn;
}

afterEach(() => vi.unstubAllGlobals());

describe("safeFetch", () => {
  it("parses a valid JSON body and passes the url to onDrift", async () => {
    const onDrift = vi.fn();
    const fetchMock = mockFetch(JSON.stringify({ id: 1, email_address: "a@b.com" }));
    const g = createGuard({ mode: "strict", onDrift });
    const init = { headers: { accept: "application/json" } };
    const r = await safeFetch(g, User, "https://api.test/me", init);

    expect(fetchMock).toHaveBeenCalledWith("https://api.test/me", init);
    expect(r.ok).toBe(true);
    expect(r.data).toEqual({ id: 1, emailAddress: "a@b.com" });
    expect(r.response?.status).toBe(200);
    expect(onDrift).toHaveBeenCalledWith(expect.objectContaining({ kind: "normalized" }), {
      schemaName: "User",
      url: "https://api.test/me",
    });
  });

  it("turns an invalid JSON body into an issue instead of throwing", async () => {
    mockFetch("<html>oops</html>");
    const onDrift = vi.fn();
    const r = await safeFetch(
      createGuard({ mode: "safe", onDrift }),
      User,
      new URL("https://api.test/me"),
    );
    expect(r.ok).toBe(false);
    expect(r.data).toEqual({ id: 0, emailAddress: "" });
    expect(r.issues).toEqual([
      expect.objectContaining({
        kind: "invalid",
        path: "",
        expected: "JSON body",
        receivedType: "text",
      }),
    ]);
    expect(onDrift.mock.calls[0][1]).toEqual({ schemaName: "User", url: "https://api.test/me" });
  });

  it("reports a 500 response without parsing it", async () => {
    mockFetch(JSON.stringify({ error: "down" }), { status: 500 });
    const r = await safeFetch(
      createGuard({ mode: "safe" }),
      User,
      new Request("https://api.test/me"),
    );
    expect(r.ok).toBe(false);
    expect(r.response?.status).toBe(500);
    expect(r.data).toEqual({ id: 0, emailAddress: "" });
    expect(r.issues[0]).toMatchObject({
      kind: "invalid",
      expected: "2xx response",
      receivedType: "http 500",
    });
  });

  it("reports network failures with a null response", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Promise.reject(new TypeError("offline"))),
    );
    const r = await safeFetch(createGuard({ mode: "strict" }), User, "/me");
    expect(r).toMatchObject({ ok: false, response: null, data: { id: 0, emailAddress: "" } });
    expect(r.issues[0].message).toBe("Request failed: offline");
  });

  it("reports unreadable bodies", async () => {
    const response = new Response("x");
    vi.spyOn(response, "text").mockRejectedValue(new Error("stream broke"));
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => response),
    );
    const r = await safeFetch(createGuard({ mode: "safe" }), User, "/me");
    expect(r.issues[0].message).toBe("Could not read body: stream broke");
  });

  it("returns drift issues from the parsed body", async () => {
    mockFetch(JSON.stringify({ id: "5", emailAddress: "a" }));
    const r = await safeFetch(createGuard({ mode: "safe" }), User, "/me");
    expect(r).toMatchObject({ ok: true, data: { id: 5, emailAddress: "a" } });
    expect(r.issues.map((i) => i.kind)).toEqual(["coerced"]);
  });
});

describe("loadRemoteAliases", () => {
  it("registers a remote alias map", async () => {
    mockFetch(JSON.stringify({ "User.emailAddress": ["mail_addr"] }));
    const g = createGuard({ mode: "safe" });
    const r = await loadRemoteAliases(g, "https://cfg.test/aliases.json");
    expect(r).toEqual({ ok: true, registered: 1, issues: [] });
    expect(g.safeParse(User, { id: 1, mail_addr: "a@b.com" }).data.emailAddress).toBe("a@b.com");
  });

  it("skips and reports malformed entries", async () => {
    mockFetch(JSON.stringify({ "User.emailAddress": ["ok"], "User.id": "nope", "User.x": [1] }));
    const onDrift = vi.fn();
    const g = createGuard({ mode: "safe", onDrift });
    const r = await loadRemoteAliases(g, "https://cfg.test/a.json");
    expect(r.ok).toBe(false);
    expect(r.registered).toBe(1);
    expect(r.issues.map((i) => i.path)).toEqual(["User.id", "User.x"]);
    expect(onDrift.mock.calls[0][1]).toEqual({
      schemaName: "RemoteAliases",
      url: "https://cfg.test/a.json",
    });
  });

  it("reports non-object payloads, bad JSON, HTTP errors and network errors without throwing", async () => {
    const g = createGuard({ mode: "strict" });
    mockFetch("[1,2]");
    expect((await loadRemoteAliases(g, "/a")).issues[0].message).toBe(
      "Remote aliases must be a JSON object",
    );
    mockFetch("{");
    expect((await loadRemoteAliases(g, "/a")).issues[0].expected).toBe("JSON body");
    mockFetch("{}", { status: 404 });
    expect((await loadRemoteAliases(g, "/a")).issues[0].receivedType).toBe("http 404");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Promise.reject(new Error("dns"))),
    );
    expect(await loadRemoteAliases(g, "/a")).toMatchObject({ ok: false, registered: 0 });
  });
});
