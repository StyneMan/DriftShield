# DriftShield vanilla example

A plain HTML + JavaScript page served by Vite. A mock API renames the email field every 3
seconds (`emailAddress` → `email_address` → `emailaddress` → ...).

- The **naive** panel reads `json.emailAddress.toLowerCase()` directly and crashes with a
  `TypeError` as soon as the key drifts.
- The **DriftShield** panel uses `safeFetch(guard, User, "/api/user")` and keeps showing the
  email, while the drift log and `onDrift` list show what changed.

```sh
pnpm install
pnpm --filter driftshield build
pnpm --filter @driftshield/example-vanilla dev
```

Files:

- `index.html`: page layout.
- `main.js`: DOM wiring and the 1-second polling loop.
- `api.js`: the mock API, the `User` schema, and the naive and guarded loaders. It is separate
  from `main.js` so `test/drift.test.js` can test the scenario without a browser.
