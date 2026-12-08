# DriftShield Angular example

An Angular CLI app (standalone components, signals, zoneless) with the same profile screen and
drifting backend as the [React](../react) and [Vue](../vue) examples. The backend is an in-memory
`HttpClient` interceptor, so there is no server or service worker:

- the email key rotates `emailAddress` → `email_address` → `emailaddress`,
- every 3rd response sends `age` as a string (`"36"`),
- every 4th response sends a role the frontend does not know (`"superuser"`).

The screen calls `http.get<User>("/api/profile", { context: withSchema(User) })`, and the template
calls `emailAddress.toLowerCase()`, `age.toFixed(0)` and `role.toUpperCase()`, which would all
throw on the raw JSON. With `driftShieldInterceptor` they never do. A dev-only drift panel is
bound to `DriftShieldService.issues`.

```sh
pnpm install
pnpm --filter driftshield --filter driftshield-angular build
pnpm --filter @driftshield/example-angular dev
```

Add `?strict` to the URL to run the guard in strict mode: drift then fails the request with a
`DriftError`, and the screen shows the error with its issues instead of the profile.

Files:

- `src/app/app.config.ts`: `provideDriftShield`, and `provideHttpClient` with
  `driftShieldInterceptor` first and the mock backend after it.
- `src/app/schemas.ts`: the `User` schema.
- `src/app/mock-backend.ts`: the in-memory backend (`mockBackendInterceptor`), 150 ms latency.
- `src/app/profile-screen.ts`: polls every 3 s; state kept in signals.
- `src/app/drift-panel.ts`: the dev-only panel (`isDevMode()`), bound to the `issues` signal.
- `src/app/app.spec.ts`: drives the screen through several drifting responses (`ng test`).

`driftshield-angular` is linked from `packages/angular/dist`, so build the library before
running or testing the example.
