# driftshield-react

React bindings for [DriftShield](https://github.com/StyneMan/DriftShield/tree/main/packages/core): keep screens rendering when a backend API changes the
shape of its JSON.

```tsx
import { d, DriftShieldProvider, useSafeFetch } from "driftshield-react";

const User = d.object(
  { id: d.int(), name: d.string(), emailAddress: d.string() },
  { name: "User" },
);

function Profile() {
  const { status, data, error } = useSafeFetch(User, "/api/user");
  if (status === "error") return <p>Could not load: {error.message}</p>;
  if (!data) return <p>Loading…</p>;
  // Works whether the API sends emailAddress, email_address or emailaddress.
  return <p>{data.emailAddress.toLowerCase()}</p>;
}

export function App() {
  return (
    <DriftShieldProvider config={{ onDrift: (issue, ctx) => console.warn(ctx, issue) }}>
      <Profile />
    </DriftShieldProvider>
  );
}
```

## Install

```sh
npm install driftshield-react
```

`react >= 18` is a peer dependency. `@tanstack/react-query >= 5` is an optional peer, needed only
if you import `driftshield-react/query`. The core (`driftshield`) is installed for you, and `d`,
`Infer`, `createGuard` and `DriftError` are re-exported.

## API

### `<DriftShieldProvider guard={guard} | config={config}>`

Provides one `Guard` to every hook below it.

- `guard`: an instance you created with `createGuard`. Use this when code outside React (for
  example a TanStack Query `select`) needs the same guard.
- `config`: a `GuardConfig`. The guard is created once, on mount. Later changes to `mode`,
  `coerce` or `reportUnknownKeys` are ignored; `onDrift` always calls the newest function you
  pass, so an inline callback is fine.
- Neither: a guard with default settings.

### `useGuard()`

Returns the provider's guard. Throws a descriptive error when called outside a provider.

### `useParsed(schema, raw, context?)`

Memoised `guard.safeParse` for data you already have (from props, a store, a socket…).
Returns `{ data, issues, ok }`, typed from the schema.

It re-parses only when `raw` or `schema` change identity (or the context's `schemaName` / `url`
values). Declare schemas at module level so their identity is stable.

### `useSafeFetch(schema, url | null, init?, options?)`

Fetches JSON and parses it with the provider's guard. Returns
`{ data, issues, ok, error, status, refetch }`, discriminated on `status`:

| `status`    | `data`                                     | `error`          |
| ----------- | ------------------------------------------ | ---------------- |
| `"idle"`    | `undefined` (`url` is `null`)              | `null`           |
| `"loading"` | previous data when refetching the same URL | `null`           |
| `"success"` | the parsed value, typed from the schema    | `null`           |
| `"error"`   | `undefined`                                | `SafeFetchError` |

- **Cancellation.** The request is aborted with an `AbortController` on unmount, when `url`
  changes and when `refetch()` starts a new one. Results of aborted requests are dropped, so
  no state is set after unmount. Safe under React 18+ StrictMode's double effects. A
  `signal` passed in `init` also aborts the request.
- **Errors are values.** Network failures (`kind: "network"`), non-2xx statuses (`"http"`,
  with `status`) and invalid JSON (`"json"`) set `status: "error"` and `error`. They are never
  thrown during render. The underlying error is in `error.cause`.
- **Drift is reported, not thrown** in safe and report-only modes: it is in `issues`, and
  `onDrift` receives `{ schemaName, url }`. In strict mode, drift throws a `DriftError` during
  render for `<DriftBoundary>` to catch (transport errors still go to `error`).
- `init`, `schema` and `options` are read when a request starts. Changing them alone does not
  refetch; change the URL or call `refetch()`.
- `options.fetch` replaces the global `fetch`; `options.schemaName` overrides the name reported
  to `onDrift`.

### `<DriftBoundary fallback onError? resetKeys? showIssues?>`

An error boundary for the `DriftError`s that the hooks throw in strict mode.

- `fallback`: a node, or `({ error, issues, reset }) => node`.
- In development (`NODE_ENV !== "production"`) the issue list is rendered under the fallback.
  Override with `showIssues`.
- `onError(error, info)`: called for each caught `DriftError`.
- `resetKeys`: when any value changes, the boundary clears the error and renders its children.
- Any other error is re-thrown to the next boundary up the tree.

### `driftshield-react/query`

A separate entry point, so apps without TanStack Query still build.

```tsx
import { guardSelect, useSafeQuery } from "driftshield-react/query";

// select: parses with guard.parse. Create it once so TanStack can memoise the result.
const selectUser = guardSelect(guard, User);
const query = useQuery({ queryKey: ["user"], queryFn: getUser, select: selectUser });

// useSafeQuery: useQuery + the provider's guard; adds `issues` to the result.
const { data, issues, isPending, error } = useSafeQuery(User, {
  queryKey: ["user"],
  queryFn: getUser,
});
```

- `guardSelect(guard, schema, context?)`: in strict mode, drift throws inside `select`, which
  TanStack Query reports as the query's `error`.
- `useSafeQuery(schema, options, context?)`: `options` are `useQuery` options without `select`.
  It parses once per response, keeps TanStack's render tracking, and in strict mode throws a
  `DriftError` during render like the other hooks.

## Strict mode in tests

The core defaults to strict mode when `NODE_ENV` is `"test"` or `"development"`. That surfaces
drift early, but means components using these hooks throw on drift unless wrapped in
`<DriftBoundary>`. Pass `config={{ mode: "safe" }}` where you want the production behaviour.

## Example

[`examples/react`](https://github.com/StyneMan/DriftShield/tree/main/examples/react) has a profile screen against a drifting mock server,
a dev-only drift panel, and a TanStack Query route.
