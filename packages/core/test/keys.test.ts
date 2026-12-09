import { describe, expect, it } from "vitest";
import { createGuard, d, normalizeKey, resolveKey } from "../src";
import { toKeyStyle } from "../src/keys";

describe("normalizeKey", () => {
  it.each([
    "emailAddress",
    "email_address",
    "EmailAddress",
    "email-address",
    "emailaddress",
    "email.address",
    "Email Address",
    "EMAIL_ADDRESS",
  ])("%s -> emailaddress", (key) => expect(normalizeKey(key)).toBe("emailaddress"));
  it("applies NFKC before lower-casing", () => {
    expect(normalizeKey("ｅｍａｉｌＡｄｄｒｅｓｓ")).toBe("emailaddress");
    expect(normalizeKey("ﬁle_name")).toBe("filename");
  });

  describe("without String.prototype.normalize (some Hermes builds)", () => {
    const original = Object.getOwnPropertyDescriptor(String.prototype, "normalize")!;
    const User = d.object({ emailAddress: d.string() }, { name: "User" });

    it.each([
      ["missing", undefined],
      [
        "throwing",
        () => {
          throw new RangeError("normalize is not supported");
        },
      ],
    ])("still folds case and separators when normalize is %s", (_label, impl) => {
      try {
        if (impl)
          Object.defineProperty(String.prototype, "normalize", { ...original, value: impl });
        else delete (String.prototype as { normalize?: unknown }).normalize;

        expect(normalizeKey("Email_Address")).toBe("emailaddress");
        // No compatibility folding without NFKC: full-width letters stay as they are.
        expect(normalizeKey("ｅｍａｉｌ")).toBe("ｅｍａｉｌ");
        const guard = createGuard({ mode: "safe" });
        expect(guard.safeParse(User, { email_address: "a@b.c" }).data.emailAddress).toBe("a@b.c");
      } finally {
        Object.defineProperty(String.prototype, "normalize", original);
      }
      expect(normalizeKey("ｅｍａｉｌ")).toBe("email");
    });
  });
  it("removes unicode whitespace", () => expect(normalizeKey("a b\tc")).toBe("abc"));
});

describe("resolveKey", () => {
  it("prefers the exact key", () => {
    expect(resolveKey({ email_address: 1, emailAddress: 2 }, "emailAddress")).toEqual({
      key: "emailAddress",
      via: "exact",
      candidates: ["emailAddress"],
    });
  });
  it("uses declared aliases before normalisation", () => {
    expect(resolveKey({ email_address: 1, mail: 2 }, "emailAddress", ["mail"])).toMatchObject({
      key: "mail",
      via: "alias",
    });
  });
  it("picks the first key in object order when several aliases match", () => {
    expect(resolveKey({ b: 1, a: 2 }, "x", ["a", "b"])).toEqual({
      key: "b",
      via: "alias",
      candidates: ["b", "a"],
    });
  });
  it("normalises keys and reports every candidate", () => {
    expect(resolveKey({ Email_Address: 1, "email-address": 2 }, "emailAddress")).toEqual({
      key: "Email_Address",
      via: "normalized",
      candidates: ["Email_Address", "email-address"],
    });
  });
  it("matches normalised aliases", () => {
    expect(resolveKey({ MAIL: 1 }, "emailAddress", ["mail"])).toMatchObject({
      key: "MAIL",
      via: "normalized",
    });
  });
  it("uses runtime aliases last", () => {
    expect(resolveKey({ contact: 1 }, "emailAddress", [], ["contact"])).toMatchObject({
      key: "contact",
      via: "runtime",
    });
  });
  it("returns undefined when nothing matches", () => {
    expect(resolveKey({ other: 1 }, "emailAddress")).toBeUndefined();
  });
  it("ignores inherited properties", () => {
    expect(resolveKey(Object.create({ emailAddress: 1 }), "emailAddress")).toBeUndefined();
  });
});

describe("key resolution inside objects", () => {
  const User = d.object({ emailAddress: d.string({ aliases: ["mail"] }) }, { name: "User" });

  it("records aliased, normalized and runtime_alias issues with the received key", () => {
    const g = createGuard({ mode: "safe" });
    expect(g.safeParse(User, { mail: "x" }).issues[0]).toMatchObject({
      kind: "aliased",
      receivedKey: "mail",
      path: "emailAddress",
    });
    expect(g.safeParse(User, { email_address: "x" }).issues[0]).toMatchObject({
      kind: "normalized",
      receivedKey: "email_address",
    });
    g.registerAliases({ "User.emailAddress": ["mail_addr"] });
    expect(g.safeParse(User, { mail_addr: "x" })).toMatchObject({
      data: { emailAddress: "x" },
      issues: [{ kind: "runtime_alias", receivedKey: "mail_addr" }],
    });
  });

  it("records ambiguity alongside the step issue", () => {
    const r = createGuard({ mode: "safe" }).safeParse(User, {
      email_address: "1",
      EmailAddress: "2",
    });
    expect(r.data).toEqual({ emailAddress: "1" });
    expect(r.issues.map((i) => i.kind)).toEqual(["normalized", "ambiguous"]);
    expect(r.issues[1].message).toContain('"email_address", "EmailAddress"');
  });

  it("does not steal a key that exactly names another field", () => {
    const S = d.object({ user_id: d.int(), userId: d.int({ optional: true }) });
    const r = createGuard({ mode: "safe" }).safeParse(S, { user_id: 1 });
    expect(r.data).toEqual({ user_id: 1 });
    expect(r.issues).toEqual([]);
  });

  it("merges, dedupes and clears runtime aliases", () => {
    const g = createGuard({ mode: "safe" });
    g.registerAliases({ "User.emailAddress": ["a"] });
    g.registerAliases({ "User.emailAddress": ["a", "b"] });
    expect(g.safeParse(User, { b: "x" }).data).toEqual({ emailAddress: "x" });
    g.clearAliases();
    expect(g.safeParse(User, { b: "x" }).ok).toBe(false);
  });

  it("ignores malformed runtime alias entries", () => {
    const g = createGuard({ mode: "safe" });
    g.registerAliases({ "User.emailAddress": "nope" as unknown as string[] });
    g.registerAliases({ "User.emailAddress": [1 as unknown as string, "ok"] });
    expect(g.safeParse(User, { ok: "x" }).data).toEqual({ emailAddress: "x" });
  });

  it("runtime aliases need a named object", () => {
    const g = createGuard({ mode: "safe" });
    g.registerAliases({ ".emailAddress": ["m"], "undefined.emailAddress": ["m"] });
    expect(g.safeParse(d.object({ emailAddress: d.string() }), { m: "x" }).ok).toBe(false);
  });
});

describe("toKeyStyle", () => {
  it.each([
    ["emailAddress", "camel", "emailAddress"],
    ["emailAddress", "snake", "email_address"],
    ["emailAddress", "kebab", "email-address"],
    ["user_id", "camel", "userId"],
    ["userID", "snake", "user_id"],
    ["XMLHttpRequest", "kebab", "xml-http-request"],
    ["address2Line", "snake", "address2_line"],
  ] as const)("%s as %s -> %s", (key, style, expected) => {
    expect(toKeyStyle(key, style)).toBe(expected);
  });
});
