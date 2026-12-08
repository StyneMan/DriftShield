import { DriftError, type ParseContext, type Schema } from "driftshield";

/** Same naming rule as the core: explicit context name, object schema name, or "anonymous". */
export function schemaNameOf(schema: Schema, context?: ParseContext): string {
  return context?.schemaName ?? (schema.kind === "object" ? schema.name : undefined) ?? "anonymous";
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
