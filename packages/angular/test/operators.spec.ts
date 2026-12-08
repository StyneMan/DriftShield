import { HttpClient } from "@angular/common/http";
import { HttpTestingController } from "@angular/common/http/testing";
import { inject, Injectable } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { firstValueFrom, of } from "rxjs";
import { afterEach, describe, expect, it } from "vitest";
import {
  createGuard,
  DriftShieldService,
  parseWith,
  parseWithGuard,
  provideDriftShield,
  type ParseResult,
} from "../src";
import { EMAIL_KEYS, setupHttp, User, userBody } from "./fixtures";

afterEach(() => TestBed.resetTestingModule());

describe("parseWith", () => {
  it("parses each value in an injection context and records the issues", async () => {
    TestBed.configureTestingModule({ providers: [provideDriftShield({ mode: "safe" })] });
    const operator = TestBed.runInInjectionContext(() => parseWith(User));

    const results = await Promise.all(
      EMAIL_KEYS.map((key) => firstValueFrom(of(userBody(key)).pipe(operator))),
    );
    for (const result of results) {
      expect(result).toEqual({
        ok: true,
        data: { id: 7, name: "Ada", emailAddress: "ada@example.com", role: "admin" },
        issues: expect.any(Array),
      });
    }
    const recorded = TestBed.inject(DriftShieldService).issues();
    expect(recorded.map((i) => i.receivedKey)).toEqual(["emailaddress", "email_address"]);
  });

  it("works in a service field initialiser with HttpClient and no interceptor", async () => {
    @Injectable({ providedIn: "root" })
    class UserApi {
      private readonly http = inject(HttpClient);
      private readonly parse = parseWith(User, { schemaName: "UserApi" });
      load() {
        return this.http.get("/api/user").pipe(this.parse);
      }
    }
    const backend = setupHttp();
    const pending = firstValueFrom(TestBed.inject(UserApi).load());
    backend.expectOne("/api/user").flush({ id: "8" });
    const result = await pending;
    expect(result.ok).toBe(false);
    expect(result.data.id).toBe(8);
    expect(TestBed.inject(DriftShieldService).issues()[0]!.schemaName).toBe("UserApi");
    TestBed.inject(HttpTestingController).verify();
  });

  it("never throws, even in strict mode", async () => {
    TestBed.configureTestingModule({ providers: [provideDriftShield({ mode: "strict" })] });
    const operator = TestBed.runInInjectionContext(() => parseWith(User));
    const result: ParseResult<unknown> = await firstValueFrom(of({}).pipe(operator));
    expect(result.ok).toBe(false);
  });

  it("throws outside an injection context", () => {
    expect(() => parseWith(User)).toThrow(/NG0203|injection context/);
  });
});

describe("parseWithGuard", () => {
  it("works outside an injection context", async () => {
    const guard = createGuard({ mode: "safe" });
    const result = await firstValueFrom(
      of(userBody("email_address")).pipe(parseWithGuard(guard, User)),
    );
    expect(result.ok).toBe(true);
    expect(result.data.emailAddress).toBe("ada@example.com");
    expect(result.issues.map((i) => i.kind)).toEqual(["normalized"]);
  });
});
