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

/** Mirrors `guard.parse`: in strict mode, any issue other than "aliased" is a `DriftError`. */
export function strictDriftError(
  guard: Guard,
  schema: Schema,
  issues: readonly Issue[],
  context?: ParseContext,
): DriftError | null {
  if (guard.mode === "strict" && issues.some((i) => i.kind !== "aliased")) {
    return new DriftError([...issues], schemaNameOf(schema, context));
  }
  return null;
}
