// Compile-time checks; `pnpm typecheck` (tsc) is what enforces them. The test only runs the code.
import { HttpClient } from "@angular/common/http";
import { inject, type EnvironmentProviders, type Signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { of, type Observable } from "rxjs";
import { describe, expect, expectTypeOf, it } from "vitest";
import {
  createGuard,
  d,
  DRIFT_SHIELD,
  DriftShieldService,
  getSafe,
  parseWith,
  parseWithGuard,
  provideDriftShield,
  withSchema,
  type Guard,
  type Infer,
  type Issue,
  type ParseResult,
  type RecordedIssue,
} from "../src";
import { User } from "./fixtures";

type User = Infer<typeof User>;

// Only type-checked, never called.
function compileOnly(http: HttpClient) {
  // The typed HttpClient call from the docs.
  const user$ = http.get<Infer<typeof User>>("/api/user", { context: withSchema(User) });
  expectTypeOf(user$).toEqualTypeOf<Observable<User>>();

  const safe$ = getSafe(http, "/api/user", User);
  expectTypeOf(safe$).toEqualTypeOf<Observable<ParseResult<User>>>();
  safe$.subscribe(({ data, issues, ok }) => {
    expectTypeOf(data.emailAddress).toEqualTypeOf<string>();
    expectTypeOf(data.role).toEqualTypeOf<"admin" | "editor" | "viewer">();
    expectTypeOf(issues).toEqualTypeOf<Issue[]>();
    expectTypeOf(ok).toEqualTypeOf<boolean>();
    // @ts-expect-error: not a field of User
    void data.email_address;
  });

  const parsed$ = http.get("/api/user").pipe(parseWith(User));
  expectTypeOf(parsed$).toEqualTypeOf<Observable<ParseResult<User>>>();
  // A typed source works too.
  of(1).pipe(parseWithGuard(createGuard(), d.int()));

  // @ts-expect-error: withSchema takes a schema
  withSchema({ id: 1 });
  // @ts-expect-error: getSafe needs a schema
  getSafe(http, "/api/user");

  expectTypeOf(provideDriftShield()).toEqualTypeOf<EnvironmentProviders>();
  provideDriftShield({ guard: createGuard(), maxIssues: 10 });
  provideDriftShield({ mode: "safe", reportUnknownKeys: true });
  // @ts-expect-error: not a mode
  provideDriftShield({ mode: "lenient" });

  expectTypeOf(inject(DRIFT_SHIELD)).toEqualTypeOf<Guard>();
  const drift = inject(DriftShieldService);
  expectTypeOf(drift.issues).toEqualTypeOf<Signal<readonly RecordedIssue[]>>();
  expectTypeOf(drift.parse(User, {})).toEqualTypeOf<User>();
  expectTypeOf(drift.safeParse(User, {})).toEqualTypeOf<ParseResult<User>>();
  // @ts-expect-error: the signal is read-only
  drift.issues.set([]);
}

describe("types", () => {
  it("compile-only checks are present", () => {
    expect(typeof compileOnly).toBe("function");
    TestBed.resetTestingModule();
  });
});
