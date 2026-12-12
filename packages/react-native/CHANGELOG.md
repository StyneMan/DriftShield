# driftshield-react-native

## 0.1.0

### Minor Changes

- 23de33f: First release of the React Native bindings: everything from driftshield-react (with a
  `DriftBoundary` that renders its issue list with `View`/`Text`), `createRemoteAliases` and
  `useRemoteAliases` (cached in AsyncStorage or any `getItem`/`setItem` storage, refreshed on
  foreground, reconnect and an interval, never throwing), and the dev-only `DriftDevPanel`.
  Optional peers: `@react-native-async-storage/async-storage`, `@react-native-community/netinfo`.

### Patch Changes

- Updated dependencies [6259a17]
- Updated dependencies [8f7aafd]
- Updated dependencies [23de33f]
  - driftshield@0.1.0
  - driftshield-react@0.1.0
