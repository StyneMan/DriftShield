# driftshield-react

## 0.1.0

### Minor Changes

- 8f7aafd: First release of the React bindings: `DriftShieldProvider`, `useGuard`, `useParsed`,
  `useSafeFetch` (abortable, StrictMode-safe, transport failures in `error`), `DriftBoundary` for
  strict-mode `DriftError`s, and the optional `driftshield-react/query` entry with `guardSelect`
  and `useSafeQuery` for TanStack Query v5.

### Patch Changes

- 23de33f: React Native support. The core no longer requires `String.prototype.normalize`: on engines
  without it (some Hermes builds) key matching skips NFKC instead of throwing. `safeFetch` no
  longer assumes a global `URL`. Both packages add a `react-native` field and export condition so
  Metro resolves one build for `import` and `require`, and driftshield-react ships a `query/`
  folder so `driftshield-react/query` resolves where package exports are off.
- Updated dependencies [6259a17]
- Updated dependencies [23de33f]
  - driftshield@0.1.0
