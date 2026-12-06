import type { DriftError, Issue } from "driftshield";
import {
  defineComponent,
  h,
  onErrorCaptured,
  shallowRef,
  watch,
  type PropType,
  type SlotsType,
  type VNodeChild,
} from "vue";
import { isDevelopment, isDriftError } from "./strict";

/** Props of the `fallback` slot. */
export interface DriftFallbackSlotProps {
  error: DriftError;
  issues: Issue[];
  /** Clears the error and renders the default slot again. */
  reset: () => void;
}

function issueList(error: DriftError): VNodeChild {
  const count = error.issues.length;
  return h("details", { "data-driftshield-issues": "", open: true }, [
    h("summary", `DriftShield: ${count} issue${count === 1 ? "" : "s"} in ${error.schemaName}`),
    h(
      "ul",
      error.issues.map((issue, i) =>
        h("li", { key: i }, [
          h("code", issue.path || "<root>"),
          ` ${issue.kind}: ${issue.message}`,
        ]),
      ),
    ),
  ]);
}

/**
 * Catches `DriftError`s raised by DriftShield composables in strict mode and renders the
 * `fallback` slot. Any other error keeps propagating to parent `onErrorCaptured` hooks and
 * `app.config.errorHandler`.
 */
export const DriftBoundary = defineComponent({
  name: "DriftBoundary",
  props: {
    /** Render the issue list under the fallback. Defaults to true unless NODE_ENV is "production". */
    showIssues: { type: Boolean as PropType<boolean | undefined>, default: undefined },
    /** When any value changes (shallow compare), a caught error is cleared. */
    resetKeys: { type: Array as PropType<readonly unknown[]>, default: undefined },
  },
  emits: {
    /** Emitted once per caught `DriftError`. */
    drift: (error: DriftError) => isDriftError(error),
  },
  // Both slots are optional at runtime; declaring them required keeps slot props non-undefined
  // in templates.
  slots: Object as SlotsType<{
    default: Record<string, never>;
    fallback: DriftFallbackSlotProps;
  }>,
  setup(props, { slots, emit }) {
    const caught = shallowRef<DriftError | null>(null);
    const reset = () => {
      caught.value = null;
    };

    onErrorCaptured((error) => {
      if (!isDriftError(error)) return; // Not ours: keep propagating.
      caught.value = error;
      emit("drift", error);
      return false;
    });

    watch(
      () => props.resetKeys,
      (next, prev) => {
        const a = next ?? [];
        const b = prev ?? [];
        if (a.length !== b.length || a.some((v, i) => !Object.is(v, b[i]))) reset();
      },
    );

    return () => {
      const error = caught.value;
      if (!error) return slots.default?.({});
      const fallback = slots.fallback?.({ error, issues: error.issues, reset }) ?? [
        h("p", { role: "alert" }, "This content could not be displayed."),
      ];
      const showIssues = props.showIssues ?? isDevelopment();
      return showIssues ? [...fallback, issueList(error)] : fallback;
    };
  },
});
