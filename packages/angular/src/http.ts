import {
  HttpContext,
  HttpContextToken,
  HttpResponse,
  type HttpClient,
  type HttpHeaders,
  type HttpInterceptorFn,
  type HttpParams,
} from "@angular/common/http";
import { inject } from "@angular/core";
import type { Infer, ParseResult, Schema } from "driftshield";
import { defer, map, type Observable } from "rxjs";
import { DriftShieldService } from "./service";

/**
 * Schema the response body of a request is parsed with, or null (the default) to leave the
 * request alone. Set it with `withSchema(schema)`.
 */
export const DRIFT_SCHEMA = new HttpContextToken<Schema | null>(() => null);

/** Internal: receives the interceptor's parse result. Used by `getSafe`. */
const DRIFT_RESULT = new HttpContextToken<((result: ParseResult<unknown>) => void) | null>(
  () => null,
);

/**
 * Marks a request for parsing by `driftShieldInterceptor`:
 *
 * ```ts
 * http.get<Infer<typeof User>>("/api/user", { context: withSchema(User) });
 * ```
 *
 * Returns a new `HttpContext`, or sets the token on `context` (which is changed) and returns it.
 */
export function withSchema(schema: Schema, context: HttpContext = new HttpContext()): HttpContext {
  return context.set(DRIFT_SCHEMA, schema);
}

/**
 * Functional interceptor that parses the body of every response whose request carries
 * `DRIFT_SCHEMA`, and replaces the body with the parsed data. Requests without a schema pass
 * through untouched; HTTP errors are not touched either.
 *
 * - Parsing goes through `DriftShieldService`, so drift shows up in its `issues` signal, and the
 *   request URL (with params) is passed to the guard as `{ url }`.
 * - In safe and report-only mode a drifting body never becomes an error: the response always
 *   carries the parsed data (with defaults for what could not be recovered).
 * - In strict mode drift makes the request fail with the `DriftError`.
 *
 * `provideHttpClient(withInterceptors([driftShieldInterceptor]))`. Put it before interceptors
 * that answer requests themselves (mock backends, caches) so it sees their responses.
 */
export const driftShieldInterceptor: HttpInterceptorFn = (req, next) => {
  const schema = req.context.get(DRIFT_SCHEMA);
  if (!schema) return next(req);

  const drift = inject(DriftShieldService);
  const sink = req.context.get(DRIFT_RESULT);
  const context = { url: req.urlWithParams };
  return next(req).pipe(
    map((event) => {
      if (!(event instanceof HttpResponse)) return event;
      const result = drift.safeParse(schema, event.body, context);
      const error = drift.strictError(schema, result, context);
      if (error) throw error;
      sink?.(result);
      return event.clone({ body: result.data });
    }),
  );
};

/** Request options accepted by `getSafe`. */
export interface GetSafeOptions {
  headers?: HttpHeaders | Record<string, string | string[]>;
  params?:
    | HttpParams
    | Record<string, string | number | boolean | ReadonlyArray<string | number | boolean>>;
  /** Copied, never changed: `getSafe` adds its own tokens to the copy. */
  context?: HttpContext;
  withCredentials?: boolean;
}

/**
 * `GET url`, parsed with `schema` by `driftShieldInterceptor`, emitting the whole parse result:
 *
 * ```ts
 * getSafe(http, "/api/user", User).subscribe(({ data, issues, ok }) => ...);
 * ```
 *
 * `ok` is false when a required field could not be recovered; `data` is still filled in. Needs
 * the interceptor (the observable fails with an explanation otherwise). In strict mode drift
 * fails the observable with the `DriftError`; HTTP errors fail it as usual.
 */
export function getSafe<S extends Schema>(
  http: HttpClient,
  url: string,
  schema: S,
  options: GetSafeOptions = {},
): Observable<ParseResult<Infer<S>>> {
  // `defer`: each subscription (a retry, say) gets its own context and captured result.
  return defer(() => {
    let captured: ParseResult<unknown> | undefined;
    const context = new HttpContext();
    if (options.context) {
      for (const token of options.context.keys()) context.set(token, options.context.get(token));
    }
    context.set(DRIFT_SCHEMA, schema).set(DRIFT_RESULT, (result) => {
      captured = result;
    });
    return http.get(url, { ...options, context, observe: "body", responseType: "json" }).pipe(
      map(() => {
        if (!captured) {
          throw new Error(
            "driftshield-angular: getSafe() needs driftShieldInterceptor. Add it with " +
              "provideHttpClient(withInterceptors([driftShieldInterceptor])).",
          );
        }
        const result = captured as ParseResult<Infer<S>>;
        captured = undefined;
        return result;
      }),
    );
  });
}
