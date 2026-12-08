import { assertInInjectionContext, inject } from "@angular/core";
import type { Guard, Infer, ParseContext, ParseResult, Schema } from "driftshield";
import { map, type OperatorFunction } from "rxjs";
import { DriftShieldService } from "./service";

/**
 * RxJS operator that parses each value with `schema`, for code that does not use the
 * interceptor: `http.get(url).pipe(parseWith(User))` emits `{ data, issues, ok }`.
 *
 * Resolves `DriftShieldService` with `inject()`, so call it in an injection context (a
 * constructor, a field initialiser, `runInInjectionContext`). The issues land in the service's
 * `issues` signal. Uses `safeParse`, so it never throws, whatever the mode. Outside an injection
 * context use `parseWithGuard`.
 */
export function parseWith<S extends Schema>(
  schema: S,
  context?: ParseContext,
): OperatorFunction<unknown, ParseResult<Infer<S>>> {
  assertInInjectionContext(parseWith);
  const drift = inject(DriftShieldService);
  return map((raw) => drift.safeParse(schema, raw, context));
}

/** `parseWith` for a guard you hold yourself; works anywhere. Not recorded by any service. */
export function parseWithGuard<S extends Schema>(
  guard: Guard,
  schema: S,
  context?: ParseContext,
): OperatorFunction<unknown, ParseResult<Infer<S>>> {
  return map((raw) => guard.safeParse(schema, raw, context));
}
