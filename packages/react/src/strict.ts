import { DriftError, type Guard, type Issue, type ParseContext, type Schema } from "driftshield";

// Local declaration so the package needs no Node typings; access is guarded at runtime.
declare const process: { env: Record<string, string | undefined> };

/** True unless NODE_ENV is "production". False when `process` is unavailable. */
export function isDevelopment(): boolean {
  try {
    return process.env.NODE_ENV !== "production";
  } catch {
    return false;
  }
}

/**
 * True for a `DriftError`, including one created by a second copy of the core package
 * (where `instanceof` would fail).
 */
export function isDriftError(error: unknown): error is DriftError {
  if (error instanceof DriftError) return true;
  return (
    error instanceof Error &&
    error.name === "DriftError" &&
    Array.isArray((error as Partial<DriftError>).issues)
  );
}

/** Same naming rule as the core: explicit context name, object schema name, or "anonymous". */
export function schemaNameOf(schema: Schema, context?: ParseContext): string {
  return context?.schemaName ?? (schema.kind === "object" ? schema.name : undefined) ?? "anonymous";
}

/** Builds a ParseContext from primitives, omitting undefined keys. */
export function contextOf(schemaName?: string, url?: string): ParseContext | undefined {
  if (schemaName === undefined && url === undefined) return undefined;
  const context: ParseContext = {};
  if (schemaName !== undefined) context.schemaName = schemaName;
  if (url !== undefined) context.url = url;
  return context;
}

/**
 * Mirrors `guard.parse`: in strict mode, any issue other than "aliased" throws a `DriftError`.
 * Hooks call this during render so the nearest `<DriftBoundary>` can catch it.
 */
export function throwOnStrictDrift(
  guard: Guard,
  schema: Schema,
  issues: readonly Issue[],
  context?: ParseContext,
): void {
  if (guard.mode === "strict" && issues.some((i) => i.kind !== "aliased")) {
    throw new DriftError([...issues], schemaNameOf(schema, context));
  }
}
