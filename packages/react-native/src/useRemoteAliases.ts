import type { Guard } from "driftshield";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useOptionalGuard } from "./env";
import {
  createRemoteAliases,
  type RemoteAliases,
  type RemoteAliasesOptions,
  type RemoteAliasesState,
} from "./remoteAliases";

/** Options for `useRemoteAliases`. `guard` defaults to the one from `<DriftShieldProvider>`. */
export interface UseRemoteAliasesOptions extends Omit<RemoteAliasesOptions, "guard"> {
  guard?: Guard;
}

export interface UseRemoteAliasesResult extends RemoteAliasesState {
  /** Fetches the remote map now. Never rejects. */
  refresh: () => Promise<RemoteAliasesState>;
}

const IDLE: RemoteAliasesState = {
  status: "idle",
  source: "none",
  lastUpdated: null,
  registered: 0,
  error: null,
};

/** Holds the current instance so `useSyncExternalStore` can follow it across restarts. */
function createHolder() {
  let current: RemoteAliases | null = null;
  let unsubscribe = () => {};
  const listeners = new Set<() => void>();
  const emit = () => {
    for (const listener of listeners) listener();
  };
  return {
    set(next: RemoteAliases | null) {
      unsubscribe();
      current = next;
      unsubscribe = next ? next.subscribe(emit) : () => {};
      emit();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: (): RemoteAliasesState => current?.getState() ?? IDLE,
    refresh: (): Promise<RemoteAliasesState> =>
      current ? current.refresh() : Promise.resolve(IDLE),
  };
}

/**
 * Runs `createRemoteAliases` for the lifetime of the component and returns its state.
 *
 * It restarts when `guard`, `url`, `storageKey`, `refreshIntervalMs` or `storage` (by identity)
 * change. `fetch` and `onError` always call the latest function passed; other options are read
 * when it (re)starts.
 */
export function useRemoteAliases(options: UseRemoteAliasesOptions): UseRemoteAliasesResult {
  const contextGuard = useOptionalGuard();
  const guard = options.guard ?? contextGuard;
  if (!guard) {
    throw new Error(
      "driftshield-react-native: useRemoteAliases() needs a guard. Pass { guard } or render it " +
        "inside <DriftShieldProvider>.",
    );
  }

  const [holder] = useState(createHolder);
  const latest = useRef(options);
  useEffect(() => {
    latest.current = options;
  });

  const { url, storageKey, refreshIntervalMs, storage } = options;
  useEffect(() => {
    const instance = createRemoteAliases({
      ...latest.current,
      guard,
      url,
      storageKey,
      refreshIntervalMs,
      storage,
      fetch: (u, i) => (latest.current.fetch ?? fetch)(u, i),
      onError: (message) => latest.current.onError?.(message),
    });
    holder.set(instance);
    return () => {
      instance.stop();
      holder.set(null);
    };
  }, [holder, guard, url, storageKey, refreshIntervalMs, storage]);

  const state = useSyncExternalStore(holder.subscribe, holder.getSnapshot, holder.getSnapshot);
  const refresh = useCallback(() => holder.refresh(), [holder]);
  return { ...state, refresh };
}
