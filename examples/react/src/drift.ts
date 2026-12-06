import { createGuard, type Issue, type Mode } from "driftshield";
import { useSyncExternalStore } from "react";

export interface DriftEntry {
  id: number;
  at: string;
  schemaName: string;
  url: string | undefined;
  issue: Issue;
}

let entries: DriftEntry[] = [];
let nextId = 1;
const listeners = new Set<() => void>();

/** Add `?strict` to the URL to see `<DriftBoundary>` take over instead of safe mode. */
export function modeFromLocation(search = globalThis.location?.search ?? ""): Mode {
  return new URLSearchParams(search).has("strict") ? "strict" : "safe";
}

/**
 * One guard for the whole app. `onDrift` fires once per unique (schema, path, kind), so the log
 * shows each kind of drift the first time it appears; `getIssuesSummary()` has running counts.
 */
export function createAppGuard(mode: Mode = modeFromLocation()) {
  return createGuard({
    mode,
    onDrift(issue, context) {
      entries = [
        {
          id: nextId++,
          at: new Date().toLocaleTimeString(),
          schemaName: context.schemaName,
          url: context.url,
          issue,
        },
        ...entries,
      ].slice(0, 50);
      for (const listener of listeners) listener();
    },
  });
}

export function resetDriftLog(): void {
  entries = [];
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useDriftLog(): DriftEntry[] {
  return useSyncExternalStore(subscribe, () => entries);
}
