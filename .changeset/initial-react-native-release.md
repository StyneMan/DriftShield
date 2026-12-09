---
"driftshield-react-native": minor
---

First release of the React Native bindings: everything from driftshield-react (with a
`DriftBoundary` that renders its issue list with `View`/`Text`), `createRemoteAliases` and
`useRemoteAliases` (cached in AsyncStorage or any `getItem`/`setItem` storage, refreshed on
foreground, reconnect and an interval, never throwing), and the dev-only `DriftDevPanel`.
Optional peers: `@react-native-async-storage/async-storage`, `@react-native-community/netinfo`.
