# DriftShield Vue example

A Vite + Vue 3 + TypeScript (`<script setup>`) app with the same profile screen and drifting
mock server ([MSW](https://mswjs.io)) as the [React example](../react):

- the email key rotates `emailAddress` → `email_address` → `emailaddress`,
- every 3rd response sends `age` as a string (`"36"`),
- every 4th response sends a role the frontend does not know (`"superuser"`).

The template calls `profile.emailAddress.toLowerCase()`, `profile.age.toFixed(0)` and
`profile.role.toUpperCase()`, which would all crash on the raw JSON. With DriftShield it never
does. A dev-only drift panel lists what drifted.

```sh
pnpm install
pnpm --filter driftshield --filter driftshield-vue build
pnpm --filter @driftshield/example-vue dev
```

Add `?strict` to the URL to run the guard in strict mode: drift then raises a `DriftError` and
the `<DriftBoundary>` fallback replaces the screen (with the issue list in development).

Files:

- `src/main.ts`: starts the MSW worker and installs `DriftShieldPlugin`.
- `src/schemas.ts`: the `Profile` schema.
- `src/drift.ts`: the app's guard and the reactive `onDrift` log used by the drift panel.
- `src/components/ProfileScreen.vue`: `useSafeFetch(Profile, "/api/profile")`, polling every 3 s.
- `src/mocks/`: the MSW handlers and browser worker. `public/mockServiceWorker.js` is generated
  by `msw init public`; do not edit it.
- `test/app.test.ts`: drives the screen through several drifting responses with MSW in Node.

The mock worker also runs in `vite build` output, because the example has no real backend.
