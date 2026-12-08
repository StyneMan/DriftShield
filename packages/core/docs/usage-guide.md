# DriftShield usage guide

This guide shows how to use DriftShield in a real frontend app, from the first schema to
monitoring drift in production. For the full list of builders, options and return types, see
the [README](../README.md).

Examples use TypeScript. Plain JavaScript works the same way: leave out the type annotations
and the `Infer` lines.

## Contents

1. [Set up one guard for your app](#1-set-up-one-guard-for-your-app)
2. [Write schemas from a real response](#2-write-schemas-from-a-real-response)
3. [Load data and render it](#3-load-data-and-render-it)
4. [Send data back to the API](#4-send-data-back-to-the-api)
5. [Handle API renames](#5-handle-api-renames)
6. [Add DriftShield to an existing app](#6-add-driftshield-to-an-existing-app)
7. [Test your API contract](#7-test-your-api-contract)
8. [Monitor drift in production](#8-monitor-drift-in-production)
9. [Use it without a build step](#9-use-it-without-a-build-step)
10. [Common questions](#10-common-questions)

## 1. Set up one guard for your app

Create the guard once, in its own module, and import it everywhere. A guard keeps drift history
and runtime aliases, so a single shared instance gives you one place to see everything.

```ts
// src/api/guard.ts
import { createGuard } from "driftshield";

export const guard = createGuard({
  onDrift(issue, { schemaName, url }) {
    console.warn(`[drift] ${schemaName}.${issue.path} (${issue.kind}): ${issue.message}`, url);
  },
});
```

Leaving out `mode` gives you the recommended behaviour:

- With `NODE_ENV` set to `development` or `test`, the guard is `strict`. `parse` throws on
  drift, so you notice it straight away.
- In production builds, or when `NODE_ENV` is not set, the guard is `safe` and never throws.

Most bundlers (Vite, webpack, esbuild, Parcel) replace `process.env.NODE_ENV` at build time. If
yours does not, the guard falls back to `safe`. To control it yourself, pass `mode`:

```ts
export const guard = createGuard({
  mode: import.meta.env.DEV ? "strict" : "safe", // Vite example
});
```

## 2. Write schemas from a real response

Start from an actual payload, not from the API documentation. Say `GET /api/users/42` returns:

```json
{
  "id": 42,
  "emailAddress": "ada@example.com",
  "displayName": "Ada",
  "role": "admin",
  "avatarUrl": null,
  "createdAt": "2024-03-01T09:00:00Z",
  "address": { "city": "London", "zip": "N1 9GU" },
  "tags": ["beta"]
}
```

Declare only the fields your UI reads, and decide how each behaves when it is missing:

```ts
// src/api/schemas.ts
import { d, type Infer } from "driftshield";

export const Address = d.object({
  city: d.string(),
  zip: d.string({ optional: true }),
});

export const User = d.object(
  {
    id: d.int(),
    emailAddress: d.string(),
    displayName: d.string({ default: "Anonymous" }),
    role: d.enum(["admin", "editor", "viewer"], { fallback: "viewer" }),
    avatarUrl: d.string({ nullable: true }),
    createdAt: d.date(),
    address: Address,
    tags: d.array(d.string(), { default: [] }),
  },
  { name: "User" },
);

export type User = Infer<typeof User>;
```

### Choosing between required, `optional`, `default` and `nullable`

| If the field...                                   | Declare it as                  | Your code gets                     |
| ------------------------------------------------- | ------------------------------ | ---------------------------------- |
| must be there for the screen to make sense        | required (no option)           | the value; `ok: false` if unusable |
| is sometimes absent, and absence means "not set"  | `{ optional: true }`           | `T \| undefined`                   |
| is sometimes absent, and has a sensible stand-in  | `{ default: value }`           | always `T`                         |
| is deliberately sent as `null`                    | `{ nullable: true }`           | `T \| null`                        |
| is an enum the backend may extend with new values | `d.enum(values, { fallback })` | always one of your known values    |

`optional` and `nullable` can be combined when the API sometimes leaves the key out and
sometimes sends `null`.

### Tips

- **Name every top-level object** (`{ name: "User" }`). The name appears in reports and
  `DriftError` messages, and runtime aliases need it.
- **Define schemas once, at module level.** Do not build them inside functions or components.
  The guard tracks some state per schema object (for `as-received` serialisation), and
  rebuilding schemas on every call also wastes work.
- **Reuse nested schemas.** `Address` above can be used in `User`, `Order` and anywhere else.
- **Use `default` for lists.** `d.array(item, { default: [] })` means `.map()` and `.length`
  always work.
- **Keep `transform` and `validate` small.** They run on every parse. Use them to clean
  values (`trim`, `toLowerCase`) and to reject values your UI cannot show.

## 3. Load data and render it

`safeFetch` combines `fetch`, `response.json()` and parsing, and it never throws. Your
rendering code always receives data of the declared type.

```ts
// src/pages/profile.ts
import { safeFetch } from "driftshield";
import { guard } from "../api/guard";
import { User } from "../api/schemas";

export async function showProfile(root: HTMLElement, id: number): Promise<void> {
  root.textContent = "Loading…";
  const { ok, data, issues } = await safeFetch(guard, User, `/api/users/${id}`);

  if (!ok) {
    // A required field was missing or unusable, or the request failed.
    // `data` is still complete and typed, so you can render it with a warning.
    console.error("Profile data incomplete", issues);
  }

  root.innerHTML = "";
  const name = document.createElement("h1");
  name.textContent = data.displayName;
  const email = document.createElement("p");
  email.textContent = data.emailAddress.toLowerCase();
  const city = document.createElement("p");
  city.textContent = data.address.city.toUpperCase();
  root.append(name, email, city);

  if (!ok) {
    const warning = document.createElement("p");
    warning.className = "warning";
    warning.textContent = "Some profile details could not be loaded.";
    root.append(warning);
  }
}
```

### What `ok` tells you

`ok` answers one question: did every **required** field arrive in a usable form?

- `ok: true` with issues: drift happened and was handled (a renamed key, `"42"` instead of
  `42`, a missing field with a default). Render normally. The issues have already been reported
  through `onDrift`.
- `ok: false`: something the UI depends on is gone. `data` is still safe to read (empty strings,
  zeros, empty arrays), but you probably want to show an error message or a retry button.

Failed requests are handled the same way. A network error, a `503`, or an HTML error page instead
of JSON all give `ok: false`, typed empty data and one `invalid` issue that describes the problem:

```ts
const result = await safeFetch(guard, User, "/api/users/42");
if (!result.ok && result.response?.status === 401) {
  redirectToLogin();
}
```

### Requests with options

The fourth argument is passed straight to `fetch`:

```ts
await safeFetch(guard, User, "/api/me", {
  headers: { Authorization: `Bearer ${token}` },
  signal: AbortSignal.timeout(5000),
});
```

### Data that does not come from `fetch`

Use `safeParse` for anything that is already JSON: WebSocket messages, `localStorage`,
`postMessage`, or responses from another HTTP client.

```ts
socket.addEventListener("message", (event) => {
  const { data } = guard.safeParse(User, JSON.parse(event.data), { url: socket.url });
  updateUser(data);
});

const cached = localStorage.getItem("user");
const user = cached ? guard.safeParse(User, JSON.parse(cached)).data : undefined;
```

`JSON.parse` itself can throw on corrupt text, so wrap it in `try/catch` when the source is not
trusted. `safeFetch` already does this for you.

### Lists

Wrap the item schema in `d.array`:

```ts
const UserList = d.array(User);
const { data: users } = await safeFetch(guard, UserList, "/api/users");
```

If the list endpoint returns an envelope such as `{ "items": [...], "total": 120 }`, describe the
envelope:

```ts
const UserPage = d.object(
  { items: d.array(User, { default: [] }), total: d.int({ default: 0 }) },
  { name: "UserPage" },
);
```

## 4. Send data back to the API

Parsed values contain `Date` objects and your own field names. Use `guard.serialize` to turn
them back into JSON the API accepts:

```ts
import { guard } from "../api/guard";
import { User } from "../api/schemas";

const body = guard.serialize(User, user, { keyStyle: "snake" });
await fetch(`/api/users/${user.id}`, {
  method: "PUT",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});
```

Pick the `keyStyle` that matches what the API expects:

- `as-declared` (the default) uses your field names unchanged.
- `snake`, `kebab` and `camel` convert every field name, at every level.
- `as-received` reuses whatever key the guard last read each field from. It is useful when the
  API is mid-migration and expects back the same spelling it sent.

## 5. Handle API renames

### A rename you know about

When the backend announces that `emailAddress` will become `contactEmail`, add the new name as
an alias before the change ships:

```ts
emailAddress: d.string({ aliases: ["contactEmail"] }),
```

Both spellings now work. Declared aliases are part of your contract, so they never throw, even
in strict mode.

Simple spelling changes such as `email_address`, `EmailAddress` or `emailaddress` need nothing at
all. Normalised matching already handles them, and reports them as `normalized` so you know the
API changed.

### A rename you discover in production

Suppose your monitoring shows `missing` issues for `User.emailAddress`, and the API now sends
`mail_addr`. Normalisation cannot match that. Runtime aliases let you fix it without shipping a
new build.

1. Host a JSON file wherever you keep remote configuration:

   ```json
   { "User.emailAddress": ["mail_addr"] }
   ```

2. Load it when the app starts, before the first request:

   ```ts
   // src/main.ts
   import { loadRemoteAliases } from "driftshield";
   import { guard } from "./api/guard";

   await loadRemoteAliases(guard, "/config/drift-aliases.json");
   startApp();
   ```

`loadRemoteAliases` never throws. If the file is missing or malformed, the problem is reported
through `onDrift` under the schema name `RemoteAliases`, and the app starts normally. Once the
fix is confirmed, move the alias into the schema's `aliases` in your next release.

Runtime aliases only apply to object schemas that have a `name`, and the key is
`"<name>.<field>"`. For a nested object, give the nested schema its own name, for example
`d.object({ city: d.string() }, { name: "Address" })`, and use `"Address.city"`.

## 6. Add DriftShield to an existing app

You probably already have a `fetch` wrapper. Adopt DriftShield one endpoint at a time.

### Step 1: observe without changing behaviour

Start with `report-only`. You get full drift reporting, but values that fail conversion are kept
as they arrived, so behaviour stays as close as possible to what you had before:

```ts
export const guard = createGuard({
  mode: "report-only",
  reportUnknownKeys: true,
  onDrift: (issue, { schemaName }) =>
    console.warn(`[drift] ${schemaName}.${issue.path} (${issue.kind}): ${issue.message}`),
});
```

```ts
// before
const user = await getJson("/api/me");

// after
const user = guard.parse(User, await getJson("/api/me"), { url: "/api/me" });
```

Important: **the parsed object only contains the fields you declared.** If existing code reads
`user.avatarUrl` and the schema does not declare it, that code now gets `undefined`. Turning on
`reportUnknownKeys` while you migrate lists every key the API sends that your schema does not
use, so you can see what to add:

```
[drift] User.avatarUrl (unknown_key): Unknown key "avatarUrl" at <root>
```

Declare every field your code reads, or use `d.any()` for fields you do not want to describe yet.

### Step 2: switch to the safe default

Once the reports look right, remove `mode` (or set it to `"safe"`) and `reportUnknownKeys`.
Development and tests become strict, production becomes safe, and unusable values are replaced
by typed fallbacks.

### Step 3: move endpoints to `safeFetch`

When you touch an endpoint, replace the wrapper call with `safeFetch` so network and JSON errors
are also handled.

## 7. Test your API contract

### Strict mode in tests

Vitest and Jest set `NODE_ENV=test`, so a guard without an explicit `mode` is strict in your test
suite. Any test that parses drifted data with `parse` fails with a `DriftError` that names the
field:

```
DriftError: API drift in User: coerced at id; normalized at emailAddress
```

### Contract tests with recorded payloads

Save real responses as fixtures and check them against your schemas. When the backend changes,
these tests tell you exactly which field moved:

```ts
// test/contract.test.ts
import { readFileSync } from "node:fs";
import { createGuard } from "driftshield";
import { describe, expect, it } from "vitest";
import { User } from "../src/api/schemas";

const fixture = (name: string): unknown =>
  JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), "utf8"));

describe("API contract", () => {
  it("GET /api/users/:id matches User", () => {
    const { ok, issues } = createGuard({ mode: "strict" }).safeParse(User, fixture("user"));
    expect(ok).toBe(true);
    expect(issues).toEqual([]);
  });
});
```

Use a fresh guard in each test so drift history and runtime aliases from one test do not affect
another.

### Testing that your UI survives drift

To check the screen still works when the API drifts, use a `safe` guard and feed it the drifted
payload:

```ts
it("renders when the email key is renamed", () => {
  const guard = createGuard({ mode: "safe" });
  const drifted = {
    id: 42,
    email_address: "ada@example.com", // was emailAddress
    role: "admin",
    avatarUrl: null,
    createdAt: "2024-03-01T09:00:00Z",
    address: { city: "London" },
  };
  const { ok, data, issues } = guard.safeParse(User, drifted);
  expect(ok).toBe(true);
  expect(data.emailAddress).toBe("ada@example.com");
  expect(issues.map((i) => i.kind)).toContain("normalized");
});
```

### Mocking `fetch` for `safeFetch`

`safeFetch` uses the global `fetch`, so you can replace it in tests:

```ts
import { vi } from "vitest";

vi.stubGlobal(
  "fetch",
  async () =>
    new Response(JSON.stringify({ id: "42", email_address: "ada@example.com" }), { status: 200 }),
);

const result = await safeFetch(createGuard({ mode: "safe" }), User, "/api/users/42");

vi.unstubAllGlobals();
```

## 8. Monitor drift in production

### Send each new kind of drift once

`onDrift` fires once per unique `(schemaName, path, kind)` per guard. With one guard per page
load, that is at most one report per field per problem per visitor, which is cheap enough to
send straight to your backend:

```ts
export const guard = createGuard({
  onDrift(issue, context) {
    navigator.sendBeacon(
      "/telemetry/drift",
      JSON.stringify({ ...context, path: issue.path, kind: issue.kind, message: issue.message }),
    );
  },
});
```

`onDrift` must not slow the app down. If it throws, DriftShield logs the error with
`console.error` and carries on, but it is still better to keep the handler simple.

### Send totals when the page closes

`getIssuesSummary()` counts every occurrence, which shows how widespread a problem is:

```ts
addEventListener("pagehide", () => {
  const summary = guard.getIssuesSummary();
  if (summary.total > 0) {
    navigator.sendBeacon("/telemetry/drift-summary", JSON.stringify(summary));
  }
});
```

### What to alert on

| Issue kind                      | What it usually means                             | Urgency                    |
| ------------------------------- | ------------------------------------------------- | -------------------------- |
| `missing`, `invalid` (required) | the UI is showing fallback values                 | high: investigate now      |
| `normalized`, `runtime_alias`   | a key was renamed; DriftShield is covering for it | medium: update the schema  |
| `coerced`                       | the API changed a type (`42` to `"42"`)           | medium: agree on the type  |
| `ambiguous`                     | the API sends two spellings of one field          | medium: ask which is right |
| `defaulted`, enum fallback      | a field or value is new or gone                   | low: review the contract   |
| `aliased`                       | an expected, declared alias                       | none                       |

## 9. Use it without a build step

The browser build works with a plain `<script>` tag and exposes `window.DriftShield`:

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Profile</title>
    <script src="https://unpkg.com/driftshield/dist/index.global.js"></script>
  </head>
  <body>
    <h1 id="name"></h1>
    <p id="email"></p>
    <script>
      const { createGuard, d, safeFetch } = window.DriftShield;

      const guard = createGuard({
        mode: "safe",
        onDrift: (issue) => console.warn("[drift]", issue.message),
      });

      const User = d.object(
        { displayName: d.string({ default: "Anonymous" }), emailAddress: d.string() },
        { name: "User" },
      );

      safeFetch(guard, User, "/api/me").then(({ data }) => {
        document.getElementById("name").textContent = data.displayName;
        document.getElementById("email").textContent = data.emailAddress;
      });
    </script>
  </body>
</html>
```

Without a bundler there is no `process.env.NODE_ENV`, so the default mode is `safe`. Set
`mode: "strict"` while you develop locally if you want drift to throw.

For a complete runnable demo, see `examples/vanilla` in the DriftShield repository. It shows a
mock API that renames a field every 3 seconds, with an unprotected panel that crashes next to a
DriftShield panel that keeps working.

## 10. Common questions

**`ok` is `true`, but `issues` is not empty. Is something wrong?**
No. The issues describe drift that DriftShield handled. They are reported through `onDrift` so
you can update your schema. `ok` is only `false` when a required field could not be recovered.

**Why does `parse` throw on my machine but not in production?**
The default mode is `strict` when `NODE_ENV` is `development` or `test`. This is intentional, so
you see drift before your users do. Use `safeParse` where you want to handle issues yourself in
every environment.

**Some fields disappeared after parsing.**
The parsed object only contains declared fields. Add the missing ones to the schema. Turn on
`reportUnknownKeys` to see which keys the API sends that you have not declared.

**My dates are a few hours off.**
A date-time string without a time zone (`2024-03-01T09:00:00`) is read as UTC. Ask the API to
include `Z` or an offset. If you cannot, use `d.custom` with your own parser.

**`1.5` was rejected for a `d.int()` field.**
`int` only accepts whole numbers, because rounding would silently change the value. Use
`d.number()` if fractions are allowed.

**`onDrift` only fired once, but the problem happens on every request.**
Reports are de-duplicated per guard by `(schemaName, path, kind)`. Use `getIssuesSummary()` for
counts. A new guard starts with empty history.

**An unknown enum value set `ok: true`. Shouldn't it fail?**
With a `fallback`, an unknown value is replaced and reported as `invalid`, but the field still
has a usable value, so `ok` stays `true`. Without a `fallback`, an unknown value on a required
field sets `ok: false`.

**Does DriftShield change the input object?**
No. It reads the input and builds new objects, arrays and dates, so the input is never changed.
Values accepted by `d.any()` and returned by `d.custom()` parsers are passed through as they are,
not copied.

**How expensive is parsing?**
Parsing walks only the shape you declared. Key normalisation only runs when a field is not found
by its exact name or declared aliases, so payloads without drift take the fast path. Unions are
the one place a value may be parsed more than once, because each member is tried in turn.
