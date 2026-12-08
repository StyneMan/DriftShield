import {
  HttpClient,
  HttpContext,
  HttpContextToken,
  HttpErrorResponse,
  provideHttpClient,
} from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { afterEach, describe, expect, it } from "vitest";
import {
  d,
  DRIFT_SCHEMA,
  DriftError,
  DriftShieldService,
  getSafe,
  isDriftError,
  provideDriftShield,
  withSchema,
  type Infer,
  type Issue,
  type ParseResult,
} from "../src";
import { EMAIL_KEYS, setupHttp, User, userBody } from "./fixtures";

type User = Infer<typeof User>;

afterEach(() => {
  try {
    TestBed.inject(HttpTestingController, null)?.verify();
  } finally {
    TestBed.resetTestingModule();
  }
});

/** Subscribes and records what the observable did. */
function watch<T>(source: { subscribe: (o: object) => unknown }) {
  const state = { values: [] as T[], error: undefined as unknown, done: false };
  source.subscribe({
    next: (v: T) => state.values.push(v),
    error: (e: unknown) => (state.error = e),
    complete: () => (state.done = true),
  });
  return state;
}

describe("driftShieldInterceptor", () => {
  it("parses all three emailAddress spellings into the same body", () => {
    const backend = setupHttp();
    const http = TestBed.inject(HttpClient);

    const bodies = EMAIL_KEYS.map((key) => {
      const state = watch<User>(http.get<User>("/api/user", { context: withSchema(User) }));
      backend.expectOne("/api/user").flush(userBody(key));
      expect(state.error).toBeUndefined();
      expect(state.done).toBe(true);
      return state.values[0];
    });

    expect(bodies[0]).toEqual({
      id: 7,
      name: "Ada",
      emailAddress: "ada@example.com",
      role: "admin",
    });
    expect(bodies[1]).toEqual(bodies[0]);
    expect(bodies[2]).toEqual(bodies[0]);
    // The raw keys are gone: only the declared field is left.
    expect(Object.keys(bodies[1]!)).not.toContain("email_address");
  });

  it("leaves requests without a schema untouched", () => {
    const backend = setupHttp();
    const http = TestBed.inject(HttpClient);
    const service = TestBed.inject(DriftShieldService);
    const raw = { id: "7", email_address: "x", extra: true };

    const state = watch<unknown>(http.get("/api/raw"));
    const req = backend.expectOne("/api/raw");
    expect(req.request.context.get(DRIFT_SCHEMA)).toBeNull();
    req.flush(raw);

    expect(state.values).toEqual([raw]);
    expect(service.issues()).toEqual([]);
  });

  it("does not turn an invalid body into an HTTP error in safe mode", () => {
    const backend = setupHttp({ mode: "safe" });
    const http = TestBed.inject(HttpClient);

    const plain = watch<User>(http.get<User>("/api/user", { context: withSchema(User) }));
    backend.expectOne("/api/user").flush({ name: ["not", "a", "name"] });
    expect(plain.error).toBeUndefined();
    expect(plain.values[0]).toEqual({ id: 0, name: "", emailAddress: "", role: "viewer" });

    const safe = watch<ParseResult<User>>(getSafe(TestBed.inject(HttpClient), "/api/user", User));
    backend.expectOne("/api/user").flush({ name: ["not", "a", "name"] });
    expect(safe.error).toBeUndefined();
    expect(safe.done).toBe(true);
    const result = safe.values[0]!;
    expect(result.ok).toBe(false);
    expect(result.data.name).toBe("");
    expect(result.issues.map((i) => `${i.path}:${i.kind}`)).toEqual(
      expect.arrayContaining(["id:missing", "name:invalid", "emailAddress:missing"]),
    );
  });

  it("surfaces a DriftError in strict mode", () => {
    const backend = setupHttp({ mode: "strict" });
    const http = TestBed.inject(HttpClient);

    const state = watch<User>(http.get<User>("/api/user", { context: withSchema(User) }));
    backend.expectOne("/api/user").flush(userBody("email_address"));
    expect(state.values).toEqual([]);
    expect(state.error).toBeInstanceOf(DriftError);
    const error = state.error as DriftError;
    expect(error.schemaName).toBe("User");
    expect(error.issues.map((i) => i.kind)).toContain("normalized");

    const viaGetSafe = watch(getSafe(http, "/api/user", User));
    backend.expectOne("/api/user").flush({});
    expect(isDriftError(viaGetSafe.error)).toBe(true);
  });

  it("lets a strict-mode body through when its only issues are declared aliases", () => {
    const backend = setupHttp({ mode: "strict" });
    const Contact = d.object(
      { emailAddress: d.string({ aliases: ["mail"] }) },
      { name: "Contact" },
    );
    const state = watch<Infer<typeof Contact>>(
      TestBed.inject(HttpClient).get("/api/contact", { context: withSchema(Contact) }),
    );
    backend.expectOne("/api/contact").flush({ mail: "ada@example.com" });
    expect(state.error).toBeUndefined();
    expect(state.values).toEqual([{ emailAddress: "ada@example.com" }]);
  });

  it("passes the request URL (with params) as context", () => {
    const seen: { issue: Issue; url: string | undefined }[] = [];
    const backend = setupHttp({
      mode: "safe",
      onDrift: (issue, context) => seen.push({ issue, url: context.url }),
    });
    const http = TestBed.inject(HttpClient);

    http
      .get("/api/user", { params: { id: 7 }, context: withSchema(User) })
      .subscribe({ error: () => {} });
    backend.expectOne("/api/user?id=7").flush(userBody("emailaddress"));

    expect(seen.map((s) => s.url)).toEqual(["/api/user?id=7"]);
    const recorded = TestBed.inject(DriftShieldService).issues();
    expect(recorded[0]).toMatchObject({
      path: "emailAddress",
      kind: "normalized",
      schemaName: "User",
      url: "/api/user?id=7",
    });
  });

  it("leaves HTTP errors alone", () => {
    const backend = setupHttp();
    const state = watch(TestBed.inject(HttpClient).get("/api/user", { context: withSchema(User) }));
    backend.expectOne("/api/user").flush("nope", { status: 503, statusText: "Unavailable" });
    expect(state.error).toBeInstanceOf(HttpErrorResponse);
    expect((state.error as HttpErrorResponse).status).toBe(503);
    expect(TestBed.inject(DriftShieldService).issues()).toEqual([]);
  });

  it("withSchema can set the token on an existing context", () => {
    const Other = new HttpContextToken<string>(() => "default");
    const context = new HttpContext().set(Other, "kept");
    expect(withSchema(User, context)).toBe(context);
    expect(context.get(DRIFT_SCHEMA)).toBe(User);
    expect(context.get(Other)).toBe("kept");
  });
});

describe("getSafe", () => {
  it("emits { data, issues, ok } and keeps the caller's context unchanged", () => {
    const backend = setupHttp();
    const Other = new HttpContextToken<string>(() => "default");
    const context = new HttpContext().set(Other, "kept");

    const state = watch<ParseResult<User>>(
      getSafe(TestBed.inject(HttpClient), "/api/user", User, {
        context,
        params: { page: 2 },
        headers: { "x-test": "1" },
      }),
    );
    const req = backend.expectOne("/api/user?page=2");
    expect(req.request.headers.get("x-test")).toBe("1");
    expect(req.request.context.get(Other)).toBe("kept");
    req.flush(userBody("email_address"));

    expect(state.values[0]).toMatchObject({ ok: true, data: { emailAddress: "ada@example.com" } });
    expect(state.values[0]!.issues.map((i) => i.kind)).toEqual(["normalized"]);
    expect(context.get(DRIFT_SCHEMA)).toBeNull();
  });

  it("parses again on every subscription", () => {
    const backend = setupHttp();
    const request = getSafe(TestBed.inject(HttpClient), "/api/user", User);
    const first = watch<ParseResult<User>>(request);
    backend.expectOne("/api/user").flush(userBody());
    const second = watch<ParseResult<User>>(request);
    backend.expectOne("/api/user").flush({ id: 9 });
    expect(first.values[0]!.ok).toBe(true);
    expect(second.values[0]!.ok).toBe(false);
    expect(second.values[0]!.data.id).toBe(9);
  });

  it("explains that the interceptor is missing", () => {
    TestBed.configureTestingModule({
      providers: [
        provideDriftShield({ mode: "safe" }),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    const state = watch(getSafe(TestBed.inject(HttpClient), "/api/user", User));
    TestBed.inject(HttpTestingController).expectOne("/api/user").flush(userBody());
    expect(String(state.error)).toMatch(/getSafe\(\) needs driftShieldInterceptor/);
  });
});
