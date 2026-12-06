import type { Infer, ParseContext, ParseResult, Schema } from "driftshield";
import { useMemo } from "react";
import { useGuard } from "./context";
import { contextOf, throwOnStrictDrift } from "./strict";

/**
 * Memoised `guard.safeParse` of data you already have.
 *
 * Re-parses only when `raw`, `schema` (by identity), the guard, or the context's `schemaName`
 * or `url` change. Declare schemas at module level so their identity is stable.
 * In strict mode, drift throws a `DriftError` during render (catch it with `<DriftBoundary>`).
 */
export function useParsed<S extends Schema>(
  schema: S,
  raw: unknown,
  context?: ParseContext,
): ParseResult<Infer<S>> {
  const guard = useGuard();
  const schemaName = context?.schemaName;
  const url = context?.url;

  const result = useMemo(
    () => guard.safeParse(schema, raw, contextOf(schemaName, url)),
    [guard, schema, raw, schemaName, url],
  );

  throwOnStrictDrift(guard, schema, result.issues, context);
  return result;
}
