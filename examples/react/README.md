# DriftShield React example

A Vite + React + TypeScript app with a profile screen backed by a mock server
([MSW](https://mswjs.io)). Every response drifts a little:

- the email key rotates `emailAddress` → `email_address` → `emailaddress`,
- every 3rd response sends `age` as a string (`"36"`),
- every 4th response sends a role the frontend does not know (`"superuser"`).

The screen calls `profile.emailAddress.toLowerCase()`, `profile.age.toFixed(0)` and
`profile.role.toUpperCase()`, which would all crash on the raw JSON. With DriftShield it never
does. A dev-only drift panel lists what drifted.

```sh
pnpm install
pnpm --filter driftshield --filter driftshield-react build
pnpm --filter @driftshield/example-react dev
```

Routes:

- `#/`: `useSafeFetch(Profile, "/api/profile")`, refetching every 3 seconds.
- `#/query`: TanStack Query's `useQuery` with `select: guardSelect(guard, Profile)`.

Add `?strict` to the URL to run the guard in strict mode: drift then throws a `DriftError` and
the `<DriftBoundary>` fallback replaces the screen (with the issue list in development) while
the rest of the app keeps working.

Files:

- `src/schemas.ts`: the `Profile` schema.
- `src/drift.ts`: the app's guard and the `onDrift` log used by the drift panel.
- `src/ProfileScreen.tsx`, `src/QueryProfileScreen.tsx`: the two screens.
- `src/mocks/`: the MSW handlers and browser worker. `public/mockServiceWorker.js` is generated
  by `msw init public`; do not edit it.
- `test/app.test.tsx`: drives both screens through several drifting responses with MSW in Node.

The mock worker also runs in `vite build` output, because the example has no real backend.
