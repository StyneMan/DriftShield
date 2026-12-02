import { describe, expect, it } from "vitest";
import { createGuard, d, type Infer } from "../src";

const Profile = d.object(
  {
    emailAddress: d.string(),
    userID: d.int(),
    lastLogin: d.date({ optional: true }),
    homeAddress: d.object({ streetName: d.string() }, { optional: true }),
    roles: d.array(d.object({ roleName: d.string() })),
    meta: d.record(d.union([d.date(), d.number()])),
    note: d.string({ nullable: true }),
  },
  { name: "Profile" },
);

const value: Infer<typeof Profile> = {
  emailAddress: "a@b.com",
  userID: 7,
  lastLogin: new Date("2024-01-15T10:30:00Z"),
  homeAddress: { streetName: "Main" },
  roles: [{ roleName: "admin" }],
  meta: { at: new Date("2024-01-01T00:00:00Z"), n: 3 },
  note: null,
};

describe("serialize", () => {
  const g = createGuard({ mode: "safe" });

  it("defaults to as-declared keys and ISO dates", () => {
    expect(g.serialize(Profile, value)).toEqual({
      emailAddress: "a@b.com",
      userID: 7,
      lastLogin: "2024-01-15T10:30:00.000Z",
      homeAddress: { streetName: "Main" },
      roles: [{ roleName: "admin" }],
      meta: { at: "2024-01-01T00:00:00.000Z", n: 3 },
      note: null,
    });
  });

  it("supports snake, kebab and camel key styles recursively", () => {
    const snake = g.serialize(Profile, value, { keyStyle: "snake" }) as Record<string, unknown>;
    expect(Object.keys(snake)).toEqual([
      "email_address",
      "user_id",
      "last_login",
      "home_address",
      "roles",
      "meta",
      "note",
    ]);
    expect(snake.home_address).toEqual({ street_name: "Main" });
    expect(snake.roles).toEqual([{ role_name: "admin" }]);
    expect(snake.meta).toEqual({ at: "2024-01-01T00:00:00.000Z", n: 3 });

    const kebab = g.serialize(Profile, value, { keyStyle: "kebab" }) as Record<string, unknown>;
    expect(kebab["email-address"]).toBe("a@b.com");
    expect(kebab["user-id"]).toBe(7);

    const camel = g.serialize(Profile, value, { keyStyle: "camel" }) as Record<string, unknown>;
    expect(camel.userId).toBe(7);
    expect(camel.emailAddress).toBe("a@b.com");
  });

  it("as-received reuses the last raw key seen for each field", () => {
    const guard = createGuard({ mode: "safe" });
    const User = d.object({ emailAddress: d.string(), name: d.string() });
    expect(
      guard.serialize(User, { emailAddress: "x", name: "n" }, { keyStyle: "as-received" }),
    ).toEqual({
      emailAddress: "x",
      name: "n",
    });
    guard.safeParse(User, { email_address: "a", name: "n" });
    expect(
      guard.serialize(User, { emailAddress: "x", name: "n" }, { keyStyle: "as-received" }),
    ).toEqual({
      email_address: "x",
      name: "n",
    });
    guard.safeParse(User, { emailaddress: "a", name: "n" });
    expect(
      guard.serialize(User, { emailAddress: "x", name: "n" }, { keyStyle: "as-received" }),
    ).toEqual({
      emailaddress: "x",
      name: "n",
    });
  });

  it("drops undefined fields, keeps nulls and serialises invalid dates as null", () => {
    const S = d.object({
      a: d.string({ optional: true }),
      b: d.date(),
      c: d.int({ nullable: true }),
    });
    expect(g.serialize(S, { a: undefined, b: new Date(NaN), c: null })).toEqual({
      b: null,
      c: null,
    });
  });

  it("passes through values that do not match the schema shape", () => {
    const S = d.object({ list: d.array(d.int()), rec: d.record(d.int()), obj: d.object({}) });
    const odd = { list: 5, rec: "x", obj: 3 } as unknown as Infer<typeof S>;
    expect(g.serialize(S, odd)).toEqual({ list: 5, rec: "x", obj: 3 });
    expect(g.serialize(d.date(), "raw" as unknown as Date)).toBe("raw");
  });

  it("serialises union members by their runtime type", () => {
    const U = d.union([
      d.literal("x"),
      d.enum(["a"]),
      d.boolean(),
      d.string(),
      d.array(d.date()),
      d.object({ fooBar: d.int() }),
    ]);
    expect(g.serialize(U, [new Date(0)] as never)).toEqual(["1970-01-01T00:00:00.000Z"]);
    expect(g.serialize(U, { fooBar: 1 } as never, { keyStyle: "snake" })).toEqual({ foo_bar: 1 });
    expect(g.serialize(U, true as never)).toBe(true);
    expect(g.serialize(U, "zzz" as never)).toBe("zzz");
    const N = d.union([d.int(), d.custom((v) => v)]);
    expect(g.serialize(N, 1 as never)).toBe(1);
  });

  it("round-trips through parse", () => {
    const wire = g.serialize(Profile, value, { keyStyle: "snake" });
    expect(createGuard({ mode: "safe" }).safeParse(Profile, wire).data).toEqual(value);
  });
});
