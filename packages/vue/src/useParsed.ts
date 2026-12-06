import type { Infer, Issue, ParseContext, Schema } from "driftshield";
import { computed, toValue, type ComputedRef, type MaybeRefOrGetter } from "vue";
import { useGuard } from "./plugin";
import { strictDriftError } from "./strict";

export interface UseParsedReturn<T> {
  /** Parsed value. In strict mode, reading it throws a `DriftError` when the input drifted. */
  data: ComputedRef<T>;
  issues: ComputedRef<Issue[]>;
  ok: ComputedRef<boolean>;
}

/**
 * Reactive `guard.safeParse` of data you already have.
 *
 * `source` can be a plain value, a ref or a getter. The parse is cached in a `computed`, so it
 * re-runs only when what `source` reads changes. In strict mode, reading `data` throws a
 * `DriftError` (in a template, `<DriftBoundary>` catches it); `issues` and `ok` never throw.
 */
export function useParsed<S extends Schema>(
  schema: S,
  source: MaybeRefOrGetter<unknown>,
  context?: ParseContext,
): UseParsedReturn<Infer<S>> {
  const guard = useGuard();
  const result = computed(() => guard.safeParse(schema, toValue(source), context));
  return {
    data: computed(() => {
      const error = strictDriftError(guard, schema, result.value.issues, context);
      if (error) throw error;
      return result.value.data;
    }),
    issues: computed(() => result.value.issues),
    ok: computed(() => result.value.ok),
  };
}
