import { createGuard, d, type Guard } from "driftshield";
import { AppState, type AppStateStatus } from "react-native";
import { detectAsyncStorage, detectNetInfo, memoryStorage, type AliasStorage } from "./storage";

/** Alias map in the same format as `guard.registerAliases`: `{ "User.emailAddress": ["mail_addr"] }`. */
export type AliasMap = Readonly<Record<string, readonly string[]>>;

/** Options for `createRemoteAliases`. */
export interface RemoteAliasesOptions {
  /** The guard to register aliases on. */
  guard: Guard;
  /** URL of a JSON alias map. */
  url: string;
  /** Cache key. Defaults to `"driftshield:remoteAliases:" + url`. */
  storageKey?: string;
  /**
   * How often to refetch while the app is in the foreground. Default 15 minutes.
   * `0` or `Infinity` disables the timer (foreground and reconnect refreshes still run).
   */
  refreshIntervalMs?: number;
  /**
   * Cache for the last good map. Defaults to AsyncStorage when it is installed, otherwise an
   * in-memory store (nothing survives a restart). Pass `null` to force memory-only.
   */
  storage?: AliasStorage | null;
  /**
   * Aliases that always apply. Each update replaces the guard's runtime aliases with
   * `baseAliases` plus the remote map, so put any aliases you register yourself here.
   */
  baseAliases?: AliasMap;
  /** Refetch when the app returns to the foreground. Default true. */
  refreshOnForeground?: boolean;
  /** Refetch when connectivity returns. Needs `@react-native-community/netinfo`. Default true. */
  refreshOnReconnect?: boolean;
  /** Custom fetch. Defaults to the global `fetch` at request time. */
  fetch?: (url: string, init?: RequestInit) => Promise<Response>;
  /** Extra request options (headers, credentials). `signal` is managed for you. */
  init?: Omit<RequestInit, "signal">;
  /**
   * Called for every failure. Failures also reach the guard's `onDrift` as an "invalid" issue at
   * path `"$remoteAliases"`, but `onDrift` only fires once per (schema, path, kind).
   */
  onError?: (message: string) => void;
}

/**
 * - `idle`: not started (only seen from `useRemoteAliases` before its effect runs) or stopped.
 * - `loading`: a fetch is in flight.
 * - `ready`: the last fetch succeeded.
 * - `error`: the last fetch failed; the previous map (cached or remote) stays in effect.
 */
export type RemoteAliasesStatus = "idle" | "loading" | "ready" | "error";

export interface RemoteAliasesState {
  status: RemoteAliasesStatus;
  /** Where the map currently in effect came from. */
  source: "none" | "cache" | "remote";
  /** When the map in effect was fetched from the server (also when it came from the cache). */
  lastUpdated: Date | null;
  /** Number of `"Schema.field"` entries in effect from the remote map. */
  registered: number;
  /** Message of the last failure, cleared by the next successful fetch. */
  error: string | null;
}

/** A running RemoteAliases instance. None of its methods throw or reject. */
export interface RemoteAliases {
  /** Settles once the cache has been read and the first fetch has finished. */
  readonly ready: Promise<RemoteAliasesState>;
  /** Fetches now. Concurrent calls share one request. */
  refresh(): Promise<RemoteAliasesState>;
  getState(): RemoteAliasesState;
  /** Called on every state change. Returns an unsubscribe function. */
  subscribe(listener: (state: RemoteAliasesState) => void): () => void;
  /** Aborts any fetch, stops timers and listeners. Aliases already registered stay. */
  stop(): void;
}

const DEFAULT_INTERVAL_MS = 15 * 60 * 1000;
const CACHE_VERSION = 1;

// Shape checks run on a private guard so they never show up in the app's drift reports.
const validator = createGuard({ mode: "safe", coerce: false });
const MapShape = d.record(d.any());
const AliasList = d.array(d.string());
const CacheShape = d.object({ v: d.literal(CACHE_VERSION), savedAt: d.number(), aliases: d.any() });

/**
 * Failures are reported through the app's guard with its public API: this schema always fails
 * its single field, producing `{ kind: "invalid", path: "$remoteAliases" }` with the reason.
 */
const Report = d.object(
  {
    $remoteAliases: d.custom((reason) => {
      throw new Error(String(reason));
    }),
  },
  { name: "RemoteAliases" },
);

interface Validated {
  aliases: Record<string, string[]>;
  /** Keys whose value was not an array of strings. */
  rejected: string[];
}

/** Validates an alias map with the core. Undefined when it is not an object at all. */
export function validateAliasMap(value: unknown): Validated | undefined {
  const top = validator.safeParse(MapShape, value);
  if (!top.ok) return undefined;
  const aliases: Record<string, string[]> = {};
  const rejected: string[] = [];
  for (const [key, list] of Object.entries(top.data)) {
    const parsed = validator.safeParse(AliasList, list);
    if (parsed.ok && parsed.issues.length === 0) aliases[key] = parsed.data;
    else rejected.push(key);
  }
  return { aliases, rejected };
}

function messageOf(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

function isAbort(e: unknown): boolean {
  return e instanceof Error && e.name === "AbortError";
}

/**
 * Keeps a guard's runtime aliases in sync with a JSON map on your server, so a renamed field
 * can be fixed without shipping a new build.
 *
 * 1. Reads the cached map from storage and registers it as soon as it is available.
 * 2. Fetches the remote map, validates it, registers it (replacing the cached one) and caches it.
 * 3. Refetches when the app returns to the foreground, when connectivity returns (with NetInfo)
 *    and every `refreshIntervalMs`.
 * 4. Never throws. Failures keep the previous map, set `status: "error"` and are reported via
 *    `onDrift` as `{ kind: "invalid", path: "$remoteAliases" }`.
 */
export function createRemoteAliases(options: RemoteAliasesOptions): RemoteAliases {
  const { guard, url } = options;
  const storageKey = options.storageKey ?? `driftshield:remoteAliases:${url}`;
  const storage =
    options.storage === null
      ? memoryStorage()
      : (options.storage ?? detectAsyncStorage() ?? memoryStorage());
  const base = options.baseAliases ?? {};
  const listeners = new Set<(state: RemoteAliasesState) => void>();

  let state: RemoteAliasesState = {
    status: "loading",
    source: "none",
    lastUpdated: null,
    registered: 0,
    error: null,
  };
  let stopped = false;
  let remoteApplied = false;
  let inflight: Promise<RemoteAliasesState> | null = null;
  let controller: AbortController | null = null;
  const cleanups: (() => void)[] = [];

  function setState(patch: Partial<RemoteAliasesState>): void {
    state = { ...state, ...patch };
    for (const listener of listeners) {
      try {
        listener(state);
      } catch (e) {
        console.error("DriftShield: RemoteAliases listener threw", e);
      }
    }
  }

  function report(message: string): void {
    try {
      guard.safeParse(Report, { $remoteAliases: message }, { url });
    } catch {
      // safeParse never throws; this only guards against a misbehaving custom guard.
    }
    try {
      options.onError?.(message);
    } catch (e) {
      console.error("DriftShield: RemoteAliases onError threw", e);
    }
  }

  function apply(aliases: AliasMap): void {
    guard.clearAliases();
    guard.registerAliases(base);
    guard.registerAliases(aliases);
  }

  if (Object.keys(base).length > 0) guard.registerAliases(base);

  async function loadCache(): Promise<void> {
    let text: string | null | undefined;
    try {
      text = await storage.getItem(storageKey);
    } catch (e) {
      report(`Could not read cached remote aliases: ${messageOf(e)}`);
      return;
    }
    // A fresher remote map wins over a cache that took longer to read.
    if (stopped || remoteApplied || text === null || text === undefined) return;

    let cached: unknown;
    try {
      cached = JSON.parse(text);
    } catch {
      cached = undefined;
    }
    const shape = validator.safeParse(CacheShape, cached);
    const map = shape.ok ? validateAliasMap(shape.data.aliases) : undefined;
    if (!map) {
      report(`Ignored unreadable cached remote aliases under "${storageKey}"`);
      return;
    }
    apply(map.aliases);
    setState({
      source: "cache",
      lastUpdated: new Date(shape.data.savedAt),
      registered: Object.keys(map.aliases).length,
    });
  }

  function fail(message: string): RemoteAliasesState {
    report(message);
    setState({ status: "error", error: message });
    return state;
  }

  async function fetchRemote(): Promise<RemoteAliasesState> {
    const abort = new AbortController();
    controller = abort;
    setState({ status: "loading" });
    const fetchImpl = options.fetch ?? ((u: string, i?: RequestInit) => fetch(u, i));

    let text: string;
    try {
      const response = await fetchImpl(url, { ...options.init, signal: abort.signal });
      if (abort.signal.aborted) return state;
      if (!response.ok) return fail(`Remote aliases: HTTP ${response.status} from ${url}`);
      text = await response.text();
    } catch (e) {
      if (abort.signal.aborted || isAbort(e)) return state;
      return fail(`Remote aliases: request to ${url} failed: ${messageOf(e)}`);
    }
    if (abort.signal.aborted) return state;

    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch (e) {
      return fail(`Remote aliases: invalid JSON from ${url}: ${messageOf(e)}`);
    }
    const map = validateAliasMap(json);
    if (!map) return fail(`Remote aliases: expected a JSON object from ${url}`);

    apply(map.aliases);
    remoteApplied = true;
    const savedAt = Date.now();
    const error =
      map.rejected.length > 0
        ? `Remote aliases: ignored ${map.rejected.length} malformed entr${
            map.rejected.length === 1 ? "y" : "ies"
          } (expected arrays of strings): ${map.rejected.join(", ")}`
        : null;
    if (error) report(error);
    setState({
      status: "ready",
      source: "remote",
      lastUpdated: new Date(savedAt),
      registered: Object.keys(map.aliases).length,
      error,
    });

    try {
      await storage.setItem(
        storageKey,
        JSON.stringify({ v: CACHE_VERSION, savedAt, aliases: map.aliases }),
      );
    } catch (e) {
      report(`Could not cache remote aliases: ${messageOf(e)}`);
    }
    return state;
  }

  function refresh(): Promise<RemoteAliasesState> {
    if (stopped) return Promise.resolve(state);
    if (!inflight) {
      inflight = fetchRemote()
        .catch((e: unknown) => fail(`Remote aliases: ${messageOf(e)}`))
        .finally(() => {
          inflight = null;
        });
    }
    return inflight;
  }

  // Foreground refresh.
  // A string on device; anything else (null before the first event, a test mock) means unknown.
  const initialAppState: unknown = AppState.currentState;
  let appState: AppStateStatus | string | undefined =
    typeof initialAppState === "string" ? initialAppState : undefined;
  if (options.refreshOnForeground !== false) {
    try {
      const subscription = AppState.addEventListener("change", (next) => {
        if (next === "active" && appState !== "active") void refresh();
        appState = next;
      });
      cleanups.push(() => subscription.remove());
    } catch (e) {
      report(`Remote aliases: could not watch AppState: ${messageOf(e)}`);
    }
  }

  // Reconnect refresh, only with NetInfo installed.
  const netInfo = options.refreshOnReconnect === false ? undefined : detectNetInfo();
  if (netInfo) {
    try {
      let offline = false;
      const unsubscribe = netInfo.addEventListener((s) => {
        // NetInfo without its native module (e.g. under Jest) may call back with no state.
        if (!s) return;
        const online = s.isConnected !== false && s.isInternetReachable !== false;
        if (online && offline) void refresh();
        offline = !online;
      });
      cleanups.push(unsubscribe);
    } catch {
      // NetInfo installed but not linked: reconnect refresh is unavailable, nothing else changes.
    }
  }

  // Interval refresh, skipped while the app is in the background.
  const interval = options.refreshIntervalMs ?? DEFAULT_INTERVAL_MS;
  if (interval > 0 && Number.isFinite(interval)) {
    const timer = setInterval(() => {
      if (!appState || appState === "active" || appState === "unknown") {
        void refresh();
      }
    }, interval);
    cleanups.push(() => clearInterval(timer));
  }

  const cache = loadCache().catch((e: unknown) => report(`Remote aliases: ${messageOf(e)}`));
  const first = refresh();
  const ready = Promise.all([cache, first]).then(() => state);

  return {
    ready,
    refresh,
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    stop() {
      if (stopped) return;
      stopped = true;
      controller?.abort();
      for (const cleanup of cleanups.splice(0)) {
        try {
          cleanup();
        } catch {
          // Ignore: we are shutting down.
        }
      }
      if (state.status === "loading") setState({ status: "idle" });
    },
  };
}
