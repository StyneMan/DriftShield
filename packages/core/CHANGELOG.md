# driftshield

## 0.1.0

### Minor Changes

- 6259a17: First release of the DriftShield core: the `d` schema builder with `Infer`, `createGuard` with
  safe / strict / report-only modes, key resolution through aliases, normalised keys and runtime
  aliases, coercion, `onDrift` reporting, `serialize` in every key style, `safeFetch`,
  `loadRemoteAliases`, and ESM, CJS and IIFE (`window.DriftShield`) builds.

### Patch Changes

- 23de33f: React Native support. The core no longer requires `String.prototype.normalize`: on engines
  without it (some Hermes builds) key matching skips NFKC instead of throwing. `safeFetch` no
  longer assumes a global `URL`. Both packages add a `react-native` field and export condition so
  Metro resolves one build for `import` and `require`, and driftshield-react ships a `query/`
  folder so `driftshield-react/query` resolves where package exports are off.
