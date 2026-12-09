---
"driftshield": patch
"driftshield-react": patch
---

React Native support. The core no longer requires `String.prototype.normalize`: on engines
without it (some Hermes builds) key matching skips NFKC instead of throwing. `safeFetch` no
longer assumes a global `URL`. Both packages add a `react-native` field and export condition so
Metro resolves one build for `import` and `require`, and driftshield-react ships a `query/`
folder so `driftshield-react/query` resolves where package exports are off.
