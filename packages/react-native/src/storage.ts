/**
 * Where RemoteAliases caches the last good alias map. AsyncStorage, MMKV (wrapped), SecureStore
 * or a test double all fit: methods may be sync or async.
 */
export interface AliasStorage {
  getItem(key: string): Promise<string | null | undefined> | string | null | undefined;
  setItem(key: string, value: string): Promise<void> | void;
}

/** A storage that lives only as long as the JavaScript runtime. */
export function memoryStorage(): AliasStorage {
  const items = new Map<string, string>();
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => {
      items.set(key, value);
    },
  };
}

function isStorage(value: unknown): value is AliasStorage {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as AliasStorage).getItem === "function" &&
    typeof (value as AliasStorage).setItem === "function"
  );
}

/**
 * `@react-native-async-storage/async-storage` when it is installed (and its native module is
 * linked), otherwise undefined.
 *
 * The literal `require` inside `try` is deliberate: Metro treats it as an optional dependency,
 * so apps without AsyncStorage still bundle. This file must stay CommonJS-compatible in the
 * React Native build for that to work (see tsup.config.ts).
 */
export function detectAsyncStorage(): AliasStorage | undefined {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("@react-native-async-storage/async-storage") as {
      default?: unknown;
    };
    const storage = mod.default ?? mod;
    return isStorage(storage) ? storage : undefined;
  } catch {
    return undefined;
  }
}

/** Minimal shape of `@react-native-community/netinfo` that RemoteAliases uses. */
export interface NetInfoLike {
  addEventListener(
    listener: (state: {
      isConnected: boolean | null;
      isInternetReachable?: boolean | null;
    }) => void,
  ): () => void;
}

/** `@react-native-community/netinfo` when installed and linked, otherwise undefined. */
export function detectNetInfo(): NetInfoLike | undefined {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("@react-native-community/netinfo") as { default?: unknown };
    const netInfo = (mod.default ?? mod) as Partial<NetInfoLike>;
    return typeof netInfo.addEventListener === "function" ? (netInfo as NetInfoLike) : undefined;
  } catch {
    return undefined;
  }
}
