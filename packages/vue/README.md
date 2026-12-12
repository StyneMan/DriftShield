# driftshield-vue

Vue 3 bindings for [DriftShield](https://github.com/StyneMan/DriftShield/tree/main/packages/core): keep screens rendering when a backend API changes the
shape of its JSON.

```ts
// main.ts
import { DriftShieldPlugin } from "driftshield-vue";
createApp(App)
  .use(DriftShieldPlugin, { onDrift: (issue, ctx) => console.warn(ctx, issue) })
  .mount("#app");
```

```vue
<script setup lang="ts">
import { d, useSafeFetch } from "driftshield-vue";

const User = d.object(
  { id: d.int(), name: d.string(), emailAddress: d.string() },
  { name: "User" },
);
const { status, data, error } = useSafeFetch(User, "/api/user");
</script>

<template>
  <p v-if="status === 'error'">Could not load: {{ error?.message }}</p>
  <!-- Works whether the API sends emailAddress, email_address or emailaddress. -->
  <p v-else-if="data">{{ data.emailAddress.toLowerCase() }}</p>
  <p v-else>Loading…</p>
</template>
```

## Install

```sh
npm install driftshield-vue
```

`vue >= 3.3` is a peer dependency. The core (`driftshield`) is installed for you, and `d`,
`Infer`, `createGuard` and `DriftError` are re-exported.

## API

### `DriftShieldPlugin`

```ts
app.use(DriftShieldPlugin, { guard }); // an existing guard from createGuard()
app.use(DriftShieldPlugin, { mode: "safe", onDrift }); // a GuardConfig: a guard is created
app.use(DriftShieldPlugin); // a guard with default settings
```

The guard is provided under the exported `GuardKey` (`InjectionKey<Guard>`) and set as
`app.config.globalProperties.$driftShield`, which is typed for templates and the Options API
through a `ComponentCustomProperties` augmentation shipped in the package's `.d.ts`.

### `useGuard()`

Injects the guard. Throws a descriptive error when the plugin is not installed, or when called
outside `setup()` / `app.runWithContext()`.

### `useParsed(schema, source, context?)`

Reactive `guard.safeParse` for data you already have. `source` is a value, a ref or a getter
(`MaybeRefOrGetter`). Returns `{ data, issues, ok }` as computed refs, typed from the schema.

The parse runs inside a `computed`, so it re-runs only when what `source` reads changes. With a
getter over reactive state that includes nested changes.

### `useSafeFetch(schema, url, init?, options?)`

Fetches JSON and parses it with the guard. Returns read-only refs
`{ data, issues, ok, error, status }` and `refetch()`.

| `status`    | `data`                                     | `error`          |
| ----------- | ------------------------------------------ | ---------------- |
| `"idle"`    | `undefined` (`url` is `null`)              | `null`           |
| `"loading"` | previous data when refetching the same URL | `null`           |
| `"success"` | the parsed value, typed from the schema    | `null`           |
| `"error"`   | `undefined`                                | `SafeFetchError` |

- **`url` is watched.** Pass a string, a ref or a getter. `null` means idle.
- **Cancellation.** Changing the URL, calling `refetch()` and disposing the component's scope
  (unmount) abort the request in flight with an `AbortController`; its result is dropped. A
  `signal` in `init` also aborts it.
- **Errors are values.** Network failures (`kind: "network"`), non-2xx statuses (`"http"`,
  with `status`) and invalid JSON (`"json"`) set `status` to `"error"`. Nothing is thrown into
  the render. The underlying error is in `error.cause`.
- **Drift** is reported in `issues`, and `onDrift` receives `{ schemaName, url }`. In strict mode
  the refs are still set, and a `DriftError` is raised through Vue's error handling
  (`onErrorCaptured` hooks, then `app.config.errorHandler`), so `<DriftBoundary>` can catch it.
- `init` (a value, ref or getter) and `options` are read when a request starts; changing them
  alone does not refetch. `options.fetch` replaces the global `fetch`; `options.schemaName`
  overrides the name reported to `onDrift`.

### `<DriftBoundary>`

Catches the `DriftError`s that the composables raise in strict mode (from `useParsed`'s `data`
during render, or from `useSafeFetch`) and renders the `fallback` slot.

```vue
<DriftBoundary :reset-keys="[route.fullPath]" @drift="report">
  <ProfileScreen />
  <template #fallback="{ error, issues, reset }">
    <p>Profile unavailable. <button @click="reset">Try again</button></p>
  </template>
</DriftBoundary>
```

- Its `onErrorCaptured` hook returns `false` only for `DriftError`; every other error keeps
  propagating to parent boundaries and `app.config.errorHandler`.
- In development (`NODE_ENV !== "production"`) the issue list is rendered under the fallback.
  Override with `show-issues`.
- `reset-keys`: when any value changes, the error is cleared and the default slot renders again.
- `@drift`: emitted once per caught `DriftError`.

## Nuxt 3

No separate module is needed. Add a plugin; it runs once per app instance, which on the server
means once per request, so no guard state is shared between users.

```ts
// plugins/driftshield.ts
import { DriftShieldPlugin } from "driftshield-vue";

export default defineNuxtPlugin((nuxtApp) => {
  nuxtApp.vueApp.use(DriftShieldPlugin, {
    mode: import.meta.dev ? "strict" : "safe",
    onDrift(issue, context) {
      if (import.meta.client) console.warn("[drift]", context.schemaName, issue);
    },
  });
});
```

`useSafeFetch` fetches on the client. For data rendered on the server, fetch with Nuxt's
`useFetch` / `useAsyncData` and parse the result with `useParsed`:

```ts
const { data: raw } = await useFetch("/api/user");
const { data: user, issues } = useParsed(User, raw);
```

## Strict mode in tests

The core defaults to strict mode when `NODE_ENV` is `"test"` or `"development"`. That surfaces
drift early, but means drift raises `DriftError` unless the component is inside
`<DriftBoundary>`. Install the plugin with `{ mode: "safe" }` where you want the production
behaviour.

## Example

[`examples/vue`](https://github.com/StyneMan/DriftShield/tree/main/examples/vue) has a profile screen against a drifting mock server and a
dev-only drift panel.
