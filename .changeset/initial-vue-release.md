---
"driftshield-vue": minor
---

First release of the Vue 3 bindings: `DriftShieldPlugin` (with `GuardKey` and a typed
`$driftShield`), `useGuard`, `useParsed` (computed refs over a value, ref or getter),
`useSafeFetch` (watched URL, abortable, transport failures in `error`) and `DriftBoundary` for
strict-mode `DriftError`s. Works with Nuxt 3 through a plugin file.
