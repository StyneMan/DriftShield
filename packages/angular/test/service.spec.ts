import { computed } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { afterEach, describe, expect, it } from "vitest";
import {
  d,
  DriftError,
  DriftShieldService,
  provideDriftShield,
  type DriftShieldOptions,
} from "../src";
import { User, userBody } from "./fixtures";

afterEach(() => TestBed.resetTestingModule());

function service(options: DriftShieldOptions = { mode: "safe" }): DriftShieldService {
  TestBed.configureTestingModule({ providers: [provideDriftShield(options)] });
  return TestBed.inject(DriftShieldService);
}

describe("DriftShieldService.issues", () => {
  it("starts empty and updates after each parse, newest first", () => {
    const drift = service();
    const count = computed(() => drift.issues().length);
    expect(drift.issues()).toEqual([]);

    drift.safeParse(User, userBody("email_address"), { url: "/a" });
    expect(count()).toBe(1);
    expect(drift.issues()[0]).toMatchObject({
      id: 1,
      path: "emailAddress",
      kind: "normalized",
      receivedKey: "email_address",
      schemaName: "User",
      url: "/a",
    });
    expect(typeof drift.issues()[0]!.at).toBe("number");

    drift.safeParse(User, { id: "7", name: "Ada", emailAddress: "x", role: "root" });
    expect(count()).toBe(3);
    expect(drift.issues()[2]!.id).toBe(1);
  });

  it("lists every issue newest first, also within one parse", () => {
    const drift = service();
    drift.safeParse(User, userBody("email_address"));
    const second = drift.safeParse(User, { id: "7", name: "Ada", emailAddress: "x", role: "root" });
    const ids = drift.issues().map((i) => i.id);
    expect(ids).toEqual([3, 2, 1]);
    expect(drift.issues().map((i) => i.path)).toEqual([
      ...second.issues.map((i) => i.path).reverse(),
      "emailAddress",
    ]);
  });

  it("does not change for a parse without issues", () => {
    const drift = service();
    const before = drift.issues();
    drift.safeParse(User, userBody());
    expect(drift.issues()).toBe(before);
  });

  it("is capped at maxIssues and can be cleared", () => {
    const drift = service({ mode: "safe", maxIssues: 2 });
    drift.safeParse(User, {});
    expect(drift.issues()).toHaveLength(2);
    drift.clearIssues();
    expect(drift.issues()).toEqual([]);
  });

  it("records nothing with maxIssues 0", () => {
    const drift = service({ mode: "safe", maxIssues: 0 });
    drift.safeParse(User, {});
    expect(drift.issues()).toEqual([]);
  });

  it("records the issues of a strict parse that throws", () => {
    const drift = service({ mode: "strict" });
    expect(() => drift.parse(User, userBody("emailaddress"))).toThrow(DriftError);
    expect(drift.issues().map((i) => i.kind)).toEqual(["normalized"]);
  });
});

describe("DriftShieldService guard methods", () => {
  it("parse returns data in safe mode and ignores aliased issues in strict mode", () => {
    expect(service().parse(User, { id: "1" }).id).toBe(1);
    TestBed.resetTestingModule();
    const strict = service({ mode: "strict" });
    const Contact = d.object({ email: d.string({ aliases: ["mail"] }) });
    expect(strict.parse(Contact, { mail: "a" })).toEqual({ email: "a" });
  });

  it("serialize and registerAliases go to the guard", () => {
    const drift = service();
    const value = drift.parse(User, userBody());
    expect(drift.serialize(User, value, { keyStyle: "snake" })).toEqual({
      id: 7,
      name: "Ada",
      email_address: "ada@example.com",
      role: "admin",
    });

    drift.registerAliases({ "User.name": ["fullName"] });
    const body = userBody();
    delete body["name"];
    const parsed = drift.safeParse(User, { ...body, fullName: "Ada L." });
    expect(parsed.data.name).toBe("Ada L.");
    expect(parsed.issues.map((i) => i.kind)).toContain("runtime_alias");
  });
});
