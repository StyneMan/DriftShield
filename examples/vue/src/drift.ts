import type { Mode } from "driftshield";
import { createGuard, type Issue } from "driftshield-vue";
import { shallowReactive } from "vue";

export interface DriftEntry {
  id: number;
  at: string;
  schemaName: string;
  url: string | undefined;
  issue: Issue;
}

/** Drift seen this session, newest first. */
export const driftLog = shallowReactive<DriftEntry[]>([]);
let nextId = 1;

/** Add `?strict` to the URL to see `<DriftBoundary>` take over instead of safe mode. */
export function modeFromLocation(search = globalThis.location?.search ?? ""): Mode {
  return new URLSearchParams(search).has("strict") ? "strict" : "safe";
}

/**
 * One guard for the whole app. `onDrift` fires once per unique (schema, path, kind), so the log
 * shows each kind of drift the first time it appears.
 */
export function createAppGuard(mode: Mode = modeFromLocation()) {
  return createGuard({
    mode,
    onDrift(issue, context) {
      driftLog.unshift({
        id: nextId++,
        at: new Date().toLocaleTimeString(),
        schemaName: context.schemaName,
        url: context.url,
        issue,
      });
      if (driftLog.length > 50) driftLog.length = 50;
    },
  });
}

export function resetDriftLog(): void {
  driftLog.length = 0;
}
