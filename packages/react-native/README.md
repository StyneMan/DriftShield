# driftshield-react-native

React Native bindings for [DriftShield](https://github.com/StyneMan/DriftShield/tree/main/packages/core): keep screens rendering when a backend API
changes the shape of its JSON, and fix renamed fields from your server without shipping a new
build.

```sh
npm install driftshield-react-native
# optional: cache remote aliases across launches, refresh on reconnect
npx expo install @react-native-async-storage/async-storage @react-native-community/netinfo
```

Requires `react` >= 18 and `react-native` >= 0.72. Runs on Hermes and JSC, with no Node or DOM
APIs. Works with Expo (managed and bare) and plain React Native CLI apps.

```tsx
import {
  d,
  DriftDevPanel,
  DriftShieldProvider,
  useRemoteAliases,
  useSafeFetch,
} from "driftshield-react-native";
import { Text } from "react-native";

const User = d.object(
  { id: d.int(), name: d.string(), emailAddress: d.string() },
  { name: "User" },
);

function Profile() {
  const { data } = useSafeFetch(User, "https://api.example.com/me");
  if (!data) return <Text>Loading…</Text>;
  // Works whether the API sends emailAddress, email_address or emailaddress.
  return <Text>{data.emailAddress.toLowerCase()}</Text>;
}

function RemoteAliases() {
  useRemoteAliases({ url: "https://config.example.com/driftshield-aliases.json" });
  return null;
}

export default function App() {
  return (
    <DriftShieldProvider config={{ onDrift: (issue, ctx) => console.warn(ctx, issue) }}>
      <RemoteAliases />
      <Profile />
      <DriftDevPanel />
    </DriftShieldProvider>
  );
}
```

## One package

Everything from [`driftshield-react`](https://github.com/StyneMan/DriftShield/tree/main/packages/react) is re-exported: `DriftShieldProvider`,
`useGuard`, `useParsed`, `useSafeFetch`, `SafeFetchError`, `isDriftError`, `createGuard`, `d`,
`DriftError` and their types. TanStack Query helpers are at `driftshield-react-native/query`.

`DriftBoundary` takes the same props as in driftshield-react, but draws its issue list with
`View` and `Text` (the web version uses `<details>`). `showIssues` defaults to `__DEV__`.

## Remote aliases

When the backend renames a field to something normalisation cannot match (`emailAddress` →
`mail_addr`), the parse reports `missing emailAddress` and the screen degrades. Publish an alias
map and every running app picks it up:

```json
{ "User.emailAddress": ["mail_addr"] }
```

Keys are `"<schema name>.<field>"`; values are the extra wire keys to accept.

```ts
import { createRemoteAliases } from "driftshield-react-native";

const remote = createRemoteAliases({
  guard,
  url: "https://config.example.com/driftshield-aliases.json",
  storageKey: "driftshield:aliases", // default: "driftshield:remoteAliases:" + url
  refreshIntervalMs: 15 * 60 * 1000, // default; 0 turns the timer off
  // storage: AsyncStorage by default when installed, else memory-only. null = memory-only.
});
await remote.ready; // optional: cache read and first fetch done
remote.refresh(); // fetch now
remote.stop(); // on teardown
```

What it does:

1. **Cache first.** Reads the last good map from storage and registers it as soon as it is read,
   usually long before the network answers. A cache read that finishes after a fresh remote map
   never overrides it.
2. **Fetch and validate.** Fetches the URL, validates the JSON with DriftShield's own schemas and
   registers it, then caches it. Entries that are not arrays of strings are skipped and reported.
3. **Refresh.** On return to the foreground (`AppState`), when connectivity comes back (with
   `@react-native-community/netinfo` installed), and every `refreshIntervalMs` while in the
   foreground. Concurrent refreshes share one request.
4. **Never throws.** A network error, HTTP error, invalid JSON or a non-object keeps the previous
   map in effect, sets `status: "error"` and is reported through the guard's `onDrift` as
   `{ kind: "invalid", path: "$remoteAliases" }` with schema name `RemoteAliases`. Like every
   issue, `onDrift` fires once per guard for that (schema, path, kind); `onError` gets every
   failure.

Each successful update **replaces** the guard's runtime aliases (`guard.clearAliases()`, then
`baseAliases`, then the remote map), so removing an entry on the server removes it in the app.
If you also call `guard.registerAliases` yourself, pass those aliases as `baseAliases` instead.

### Storage

`storage` is any object with `getItem` and `setItem` (sync or async):

```ts
// `mmkv` is your react-native-mmkv instance.
const storage = {
  getItem: (key: string) => mmkv.getString(key) ?? null,
  setItem: (key: string, value: string) => mmkv.set(key, value),
};
```

Without `storage` it uses `@react-native-async-storage/async-storage` when it is installed and
linked, and otherwise runs memory-only (nothing survives a restart, everything else works). Both
AsyncStorage and NetInfo are optional peer dependencies: apps without them bundle and run.

### `useRemoteAliases(options)`

The same options, with `guard` defaulting to the provider's. Returns
`{ status, lastUpdated, source, registered, error, refresh }`:

- `status`: `"idle" | "loading" | "ready" | "error"`.
- `lastUpdated`: when the map in effect was fetched from the server (a `Date`, or `null`).
- `source`: `"none" | "cache" | "remote"`.
- `refresh()`: fetch now; resolves with the new state, never rejects.

It restarts when `guard`, `url`, `storageKey`, `refreshIntervalMs` or `storage` change; `fetch`
and `onError` always call the latest function.

## `<DriftDevPanel />`

A small list of the issues the guard has seen (from `guard.getIssuesSummary()`), newest first,
built from `View`, `Text`, `FlatList` and `Pressable`. It renders `null` when `__DEV__` is false,
so it can stay in the tree of a release build.

Props: `guard` (default: the provider's), `maxItems` (20), `pollIntervalMs` (1000; `0` turns
polling off), `initiallyCollapsed`, `title`, `style`.

## Runtime notes

- **Hermes without Unicode normalisation.** Key matching uses `String.prototype.normalize("NFKC")`
  when the engine has it. Where it is missing or throws, DriftShield skips NFKC and still folds
  case and `_` `-` `.` whitespace, so `email_address` still matches `emailAddress`; only
  compatibility forms such as full-width letters stop matching.
- **Metro.** The package has `main`, `react-native` and `exports` (with a `react-native`
  condition), so Metro resolves the same build with or without package exports enabled. The
  React Native build is CommonJS on purpose: Metro only treats the AsyncStorage and NetInfo
  `require` calls as optional in that form.
