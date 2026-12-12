# driftshield

Stop frontend apps from crashing when a backend API changes the shape of its JSON.

Your code reads `user.emailAddress`. One release the API sends `email_address`, the next
`emailaddress`. Without protection, `user.emailAddress.toLowerCase()` throws
`TypeError: Cannot read properties of undefined` and the screen goes blank.

DriftShield sits between `fetch` and your code. It finds the renamed key, converts values that
changed type, fills in safe values for anything unusable, and tells you exactly what drifted, so
you can fix the contract before your users notice.

```ts
guard.parse(User, { id: 1, emailAddress: "a@b.com" }).emailAddress; // "a@b.com"
guard.parse(User, { id: 1, email_address: "a@b.com" }).emailAddress; // "a@b.com"
guard.parse(User, { id: "1", emailaddress: "a@b.com" }).emailAddress; // "a@b.com"
```

- **Zero runtime dependencies**, under 5 kB minified and gzipped
- **ESM, CommonJS and a `<script>` build** (`window.DriftShield`)
- **Fully typed**: `Infer<typeof Schema>` gives you the parsed TypeScript type
- **Never throws in production**: bad JSON, HTTP errors and hostile input all become reported issues

New to DriftShield? The [usage guide](docs/usage-guide.md) walks through setting up a guard,
writing schemas, rendering data, handling renames, adopting it in an existing app, testing and
monitoring. This README is the reference.

## Contents

- [Install](#install)
- [Quick start](#quick-start)
- [Defining schemas](#defining-schemas)
- [Creating a guard](#creating-a-guard)
- [Modes](#modes)
- [How keys are resolved](#how-keys-are-resolved)
- [How values are coerced](#how-values-are-coerced)
- [What happens to unusable values](#what-happens-to-unusable-values)
- [Reporting drift](#reporting-drift)
- [Fetching data](#fetching-data)
- [Runtime aliases](#runtime-aliases)
- [Serialising back to the API](#serialising-back-to-the-api)
- [API reference](#api-reference)
- [How it prevents crashes](#how-it-prevents-crashes)
- [Limitations](#limitations)

## Install

```sh
npm install driftshield
# or
pnpm add driftshield
# or
yarn add driftshield
```

Without a bundler, load the browser build. It exposes everything on `window.DriftShield`:

```html
<script src="https://unpkg.com/driftshield/dist/index.global.js"></script>
<script>
  const { createGuard, d, safeFetch } = window.DriftShield;
</script>
```

Requirements: any ES2020 runtime. `safeFetch` and `loadRemoteAliases` use the global `fetch`
(all modern browsers, Node 18+).

## Quick start

```ts
import { createGuard, d, safeFetch, type Infer } from "driftshield";

// 1. Describe the data your UI needs.
const User = d.object(
  {
    id: d.int(),
    emailAddress: d.string({ aliases: ["mail"] }),
    role: d.enum(["admin", "viewer"], { fallback: "viewer" }),
    tags: d.array(d.string(), { default: [] }),
    createdAt: d.date({ optional: true }),
  },
  { name: "User" },
);

type User = Infer<typeof User>;
// {
//   id: number;
//   emailAddress: string;
//   role: "admin" | "viewer";
//   tags: string[];
//   createdAt: Date | undefined;
// }

// 2. Create one guard for your app and tell it where to report drift.
const guard = createGuard({
  onDrift: (issue, ctx) =>
    console.warn(`[drift] ${ctx.schemaName}.${issue.path}: ${issue.message}`),
});

// 3. Fetch through the guard. This never throws.
const { ok, data, issues } = await safeFetch(guard, User, "/api/me");

render(data.emailAddress.toLowerCase()); // safe: data always matches the User type
```

If you already have the JSON (from a WebSocket, `localStorage`, another HTTP client), use
`guard.safeParse(User, json)` or `guard.parse(User, json)` instead.

## Defining schemas

Schemas are built with the `d` object. Each builder returns a plain object describing the
expected value, so schemas are cheap to create and can be shared between files.

### Builders

| Builder                       | Parses to            | Accepts                                                                    |
| ----------------------------- | -------------------- | -------------------------------------------------------------------------- |
| `d.string(opts?)`             | `string`             | strings; finite numbers and booleans via `String()` when coercing          |
| `d.number(opts?)`             | `number`             | finite numbers; numeric strings such as `"12"`, `" 7 "`, `"1e3"`           |
| `d.int(opts?)`                | `number`             | as `number`, and the result must be a whole number                         |
| `d.boolean(opts?)`            | `boolean`            | booleans; `"true"`/`"false"`, `"yes"`/`"no"`, `"1"`/`"0"`, `1`/`0`         |
| `d.date(opts?)`               | `Date`               | `Date` objects, ISO-8601 strings, epoch numbers when coercing              |
| `d.enum(values, opts?)`       | union of `values`    | one of `values`; case-insensitive when coercing; `fallback` for the rest   |
| `d.literal(value, opts?)`     | the literal          | exactly `value` (string, number, boolean or `null`)                        |
| `d.object(shape, opts?)`      | object               | objects; each field is found with [key resolution](#how-keys-are-resolved) |
| `d.array(item, opts?)`        | `T[]`                | arrays; a single value is wrapped and `null` becomes `[]` when coercing    |
| `d.record(value, opts?)`      | `Record<string, T>`  | objects with any keys, each value parsed with `value`                      |
| `d.union([a, b, ...], opts?)` | `A \| B \| ...`      | the first member that matches exactly, else the first that matches coerced |
| `d.any(opts?)`                | `unknown`            | anything except a missing value, including `null`                          |
| `d.custom(parser, opts?)`     | parser's return type | whatever `parser` returns; throwing from `parser` marks the value invalid  |

### Options for every builder

| Option      | Type                    | Effect                                                                               |
| ----------- | ----------------------- | ------------------------------------------------------------------------------------ |
| `aliases`   | `string[]`              | Other wire keys that hold this field, e.g. `["mail", "e_mail"]`.                     |
| `default`   | `T`                     | Used when the value is missing or invalid. Removes `undefined` from the type.        |
| `optional`  | `boolean`               | A missing or invalid value becomes `undefined`. Type becomes `T \| undefined`.       |
| `nullable`  | `boolean`               | `null` is a valid value. Type becomes `T \| null`.                                   |
| `coerce`    | `boolean`               | Allow [conversions](#how-values-are-coerced). Defaults to the guard's `coerce` (on). |
| `transform` | `(value: T) => T`       | Runs after conversion. Throwing marks the value invalid.                             |
| `validate`  | `(value: T) => boolean` | Runs after `transform`. Returning `false` or throwing marks the value invalid.       |

Extra options:

- `d.enum(values, { fallback })`: value used when the input is not one of `values`.
- `d.object(shape, { name })`: name used in reports, `DriftError` and runtime alias keys.
  Name every top-level object schema.
- `d.object(shape, { reportUnknownKeys })`: report keys that no field used, for this object only.

### Examples

```ts
const Address = d.object({ city: d.string(), zip: d.string() });

const Order = d.object(
  {
    id: d.string(),
    status: d.enum(["pending", "paid", "shipped"], { fallback: "pending" }),
    total: d.number({ validate: (n) => n >= 0 }),
    email: d.string({ transform: (s) => s.trim().toLowerCase() }),
    note: d.string({ nullable: true }),
    shipTo: Address,
    items: d.array(d.object({ sku: d.string(), qty: d.int({ default: 1 }) })),
    metadata: d.record(d.string(), { optional: true }),
    discount: d.union([d.number(), d.literal("none")]),
    color: d.custom((v) => {
      if (typeof v !== "string" || !/^#[0-9a-f]{6}$/i.test(v)) throw new Error("not a hex colour");
      return v;
    }),
  },
  { name: "Order" },
);

type Order = Infer<typeof Order>;
```

`transform` and `validate` receive the already converted value, so in `d.number({ validate })`
the argument is a `number` even if the API sent `"12"`.

## Creating a guard

A guard holds configuration, runtime aliases and drift history. Create one per app (or per API)
and reuse it everywhere.

```ts
const guard = createGuard({
  mode: "safe", // "safe" | "strict" | "report-only"
  onDrift: (issue, context) => {}, // called once per unique (schemaName, path, kind)
  reportUnknownKeys: false, // report keys that no field used
  coerce: true, // default for fields without their own `coerce`
});
```

Every option is optional. Without `mode`, the guard uses `strict` when `process.env.NODE_ENV`
is `"test"` or `"development"`, and `safe` otherwise, including in browsers where `process`
does not exist. Most bundlers replace `process.env.NODE_ENV` at build time. If yours does not,
set `mode` explicitly.

### `safeParse` vs `parse`

```ts
const result = guard.safeParse(User, json);
// { ok: boolean, data: User, issues: Issue[] }

const user = guard.parse(User, json);
// User; throws DriftError in strict mode
```

- `safeParse` never throws, whatever the mode. Use it when you want to inspect `ok` and `issues`.
- `parse` returns `data` directly. In `strict` mode it throws a `DriftError` when anything other
  than a declared alias was needed. In `safe` and `report-only` modes it never throws.

Both accept an optional third argument, `{ schemaName?, url? }`, which overrides the reported
schema name and adds the URL to the `onDrift` context.

`ok` is `false` only when a **required** field (no `optional`, no `default`) was missing or
invalid. Drift that was handled, such as a renamed key or a coerced number, leaves `ok` as `true`
and is listed in `issues`.

## Modes

| Mode          | `parse` throws?               | Unusable values become                        | Use it for                          |
| ------------- | ----------------------------- | --------------------------------------------- | ----------------------------------- |
| `safe`        | Never                         | default, `undefined`, `null` or a typed empty | production                          |
| `strict`      | On any issue except `aliased` | same as `safe` (for `safeParse`)              | development, tests, CI              |
| `report-only` | Never                         | the raw value is kept unchanged               | trialling DriftShield on a live app |

`strict` mode treats declared `aliases` as part of the contract, so they never throw. Normalised
keys, coercion, defaults and fallbacks all do, so you see drift the moment it appears in
development.

```ts
import { DriftError } from "driftshield";

try {
  createGuard({ mode: "strict" }).parse(User, {
    id: "1",
    email_address: "a@b.com",
    role: "admin",
    tags: [],
  });
} catch (e) {
  if (e instanceof DriftError) {
    e.message; // "API drift in User: coerced at id; normalized at emailAddress"
    e.schemaName; // "User"
    e.issues; // every Issue found
  }
}
```

`report-only` is for adopting DriftShield gradually. You get full reporting, but values that
fail conversion are passed through unchanged, so behaviour stays as close as possible to what
it was without DriftShield. Missing fields still get a fallback value.

## How keys are resolved

For each field in an object schema, DriftShield looks for the value in this order and stops at
the first step that finds a key:

| Step | Looks for                                            | Issue recorded  |
| ---- | ---------------------------------------------------- | --------------- |
| 1    | the exact field name                                 | none            |
| 2    | a declared `aliases` entry                           | `aliased`       |
| 3    | a key that normalises to the field name or an alias  | `normalized`    |
| 4    | a [runtime alias](#runtime-aliases) for `Name.field` | `runtime_alias` |

Normalising a key applies Unicode NFKC, lower-cases it, and removes `_`, `-`, `.` and
whitespace. These all match the field `emailAddress`:

```
emailAddress  email_address  EmailAddress  email-address
emailaddress  EMAIL_ADDRESS  email.address  "Email Address"
```

Rules that keep resolution predictable:

- **Exact names are protected.** A key that exactly matches another declared field is never
  taken by steps 2 to 4. With fields `user_id` and `userId`, the key `user_id` always goes to
  `user_id`.
- **Ambiguity is reported.** If several keys match at the same step (for example both
  `email_address` and `EmailAddress`), the first one in the JSON object wins and an `ambiguous`
  issue lists every candidate.
- **Only own properties count.** Inherited and prototype keys are ignored, and `__proto__` in
  the input cannot pollute the output.

You can use the same logic directly:

```ts
import { normalizeKey, resolveKey } from "driftshield";

normalizeKey("Email_Address"); // "emailaddress"
resolveKey({ email_address: "a@b.com" }, "emailAddress");
// { key: "email_address", via: "normalized", candidates: ["email_address"] }
```

## How values are coerced

Coercion only performs lossless conversions. Each one records a `coerced` issue.

| Schema           | Converts                                                                                           |
| ---------------- | -------------------------------------------------------------------------------------------------- |
| `string`         | finite numbers and booleans: `42` → `"42"`, `true` → `"true"`                                      |
| `number` / `int` | numeric strings: `"42"` → `42`, `" 3.5 "` → `3.5`, `"1e3"` → `1000`                                |
| `boolean`        | `"true"`, `"yes"`, `"1"`, `1` → `true`; `"false"`, `"no"`, `"0"`, `0` → `false` (case-insensitive) |
| `date`           | epoch numbers: above `1e11` as milliseconds, otherwise seconds                                     |
| `enum`           | case-insensitive match: `"ADMIN"` → `"admin"`, `"2"` → `2`                                         |
| `literal`        | the same conversions, if the result equals the literal                                             |
| `array`          | a single value → one-item array; `null` → `[]`                                                     |
| `union`          | tries every member without coercion first, then with coercion                                      |

Never converted: `NaN`, `Infinity`, objects to strings, `"12px"` to a number, non-whole numbers
to `int`.

ISO-8601 date strings (`2024-01-15`, `2024-01-15T10:30:00Z`, `2024-01-15T10:30:00+02:00`) are the
normal format for `d.date()` and are not counted as coercion. A date-time without a time zone is
read as UTC, and impossible dates such as `2024-02-30` are invalid.

Turn coercion off for the whole guard with `createGuard({ coerce: false })`, or for one field
with `d.number({ coerce: false })`.

## What happens to unusable values

A value is unusable when it is missing, or when it is the wrong type and cannot be coerced.
DriftShield replaces it with the first that applies:

1. The field's `default` (a fresh copy each time, so defaults are never shared)
2. `undefined` if the field is `optional`
3. `null` if the field is `nullable`
4. A typed empty value:

| Schema          | Empty value                                           |
| --------------- | ----------------------------------------------------- |
| `string`        | `""`                                                  |
| `number`, `int` | `0`                                                   |
| `boolean`       | `false`                                               |
| `date`          | `new Date(0)` (the Unix epoch)                        |
| `enum`          | its `fallback`, otherwise its first value             |
| `literal`       | the literal                                           |
| `array`         | `[]`                                                  |
| `record`        | `{}`                                                  |
| `object`        | an object with every field set to its own empty value |
| `union`         | the first member's empty value                        |
| `any`, `custom` | `null`                                                |

Because empty objects are filled in field by field, code like `user.address.city.toUpperCase()`
keeps working even when `address` is missing entirely.

If the field was required, `ok` becomes `false` so you can show an error state. The data is
still complete and correctly typed.

## Reporting drift

### Issues

Every difference between the schema and the input is recorded as an `Issue`:

```ts
interface Issue {
  path: string; // "items[2].sku"; "" for the root value
  kind: IssueKind;
  expected?: string; // "int", "enum(admin|viewer)", "User"
  receivedKey?: string; // the raw key used, when it differs from the field name
  receivedType?: string; // "string", "null", "array", "object", ...
  message: string; // human-readable summary
}
```

| Kind            | Meaning                                                   | Sets `ok: false`?            |
| --------------- | --------------------------------------------------------- | ---------------------------- |
| `aliased`       | read from a declared alias                                | no                           |
| `normalized`    | read from a key that differs only in case or separators   | no                           |
| `runtime_alias` | read from a runtime alias                                 | no                           |
| `coerced`       | value converted to the declared type                      | no                           |
| `defaulted`     | required field missing, `default` used                    | no                           |
| `ambiguous`     | several keys matched one field                            | no                           |
| `unknown_key`   | key not used by any field (only with `reportUnknownKeys`) | no                           |
| `missing`       | required field missing, no default                        | yes                          |
| `invalid`       | value unusable (or an enum fell back)                     | only if required, no default |

An optional field with a `default` that is missing is not drift, so it records nothing.

### `onDrift`

`onDrift(issue, context)` is called **once per unique `(schemaName, path, kind)`** for the
lifetime of the guard. A list endpoint that returns 500 users with a renamed key produces one
call, not 500. `context` is `{ schemaName, url? }`.

```ts
const guard = createGuard({
  onDrift(issue, { schemaName, url }) {
    analytics.track("api_drift", { schemaName, url, path: issue.path, kind: issue.kind });
  },
});
```

If `onDrift` throws, the error is logged with `console.error` and parsing continues.

### `getIssuesSummary()`

Unlike `onDrift`, the summary counts every occurrence:

```ts
guard.getIssuesSummary();
// {
//   total: 1502,
//   byKind: { normalized: 1500, coerced: 2 },
//   entries: [
//     { schemaName: "User", path: "emailAddress", kind: "normalized", count: 1500,
//       lastMessage: 'Read emailAddress from key "email_address" (normalized)' },
//     ...
//   ]
// }
```

The returned object is a copy and can be changed freely.

## Fetching data

```ts
const { ok, data, issues, response } = await safeFetch(guard, User, "/api/me", {
  headers: { Authorization: `Bearer ${token}` },
});
```

`safeFetch(guard, schema, input, init?)` calls the global `fetch(input, init)`, parses the JSON
body with `guard.safeParse`, and passes the URL to `onDrift`. It **never throws** or rejects:

| Problem         | Result                                                                 |
| --------------- | ---------------------------------------------------------------------- |
| network error   | `ok: false`, typed empty `data`, one `invalid` issue, `response: null` |
| non-2xx status  | `ok: false`, typed empty `data`, one `invalid` issue, the `response`   |
| unreadable body | `ok: false`, typed empty `data`, one `invalid` issue, the `response`   |
| invalid JSON    | `ok: false`, typed empty `data`, one `invalid` issue, the `response`   |
| valid JSON      | the result of `guard.safeParse`, plus the `response`                   |

`input` can be a string, a `URL` or a `Request`. Use `response` to read headers or the status.

## Runtime aliases

Sometimes you learn about a rename after you have shipped. Runtime aliases let you fix it
without a release. Keys are `"SchemaName.field"`, so they only apply to object schemas
declared with a `name`.

```ts
guard.registerAliases({ "User.emailAddress": ["contact_email"] });
guard.parse(User, { id: 1, contact_email: "a@b.com" }).emailAddress; // "a@b.com"

guard.clearAliases(); // remove all runtime aliases
```

Calling `registerAliases` again merges new aliases with the existing ones.

To load them from a config file or feature-flag service, use `loadRemoteAliases`. It expects a
JSON object of string arrays:

```json
{ "User.emailAddress": ["contact_email", "mail_addr"], "Order.total": ["amount"] }
```

```ts
const { ok, registered, issues } = await loadRemoteAliases(guard, "/config/aliases.json");
```

It never throws. Entries that are not arrays of strings are skipped and reported as `invalid`
issues under the schema name `RemoteAliases`. The valid ones are still registered.

## Serialising back to the API

`guard.serialize(schema, value, options?)` turns a parsed value back into a JSON-ready value for
`POST` and `PUT` requests. Pass the result to `JSON.stringify`.

```ts
const body = guard.serialize(User, user, { keyStyle: "snake" });
await fetch("/api/me", { method: "PUT", body: JSON.stringify(body) });
```

| `keyStyle`              | `emailAddress` becomes                                               |
| ----------------------- | -------------------------------------------------------------------- |
| `as-declared` (default) | `emailAddress`                                                       |
| `camel`                 | `emailAddress`                                                       |
| `snake`                 | `email_address`                                                      |
| `kebab`                 | `email-address`                                                      |
| `as-received`           | the raw key this guard last read the field from, e.g. `emailaddress` |

- Key styles apply to every nested object field. Keys inside a `d.record` are left as they are.
- `Date` values become ISO strings; invalid dates become `null`.
- Fields that are `undefined` are left out; `null` is kept.
- With `as-received`, fields the guard has never read keep their declared name.

## API reference

```ts
import {
  d, // schema builders
  createGuard, // (config?: GuardConfig) => Guard
  safeFetch, // (guard, schema, input, init?) => Promise<FetchResult<T>>
  loadRemoteAliases, // (guard, url, init?) => Promise<RemoteAliasesResult>
  normalizeKey, // (key: string) => string
  resolveKey, // (obj, fieldName, aliases?, runtimeAliases?) => ResolvedKey | undefined
  DriftError, // Error subclass with .issues and .schemaName
  type Infer, // Infer<typeof Schema> → parsed type
} from "driftshield";
```

### `Guard`

| Member                               | Returns                 | Description                                                           |
| ------------------------------------ | ----------------------- | --------------------------------------------------------------------- |
| `mode`                               | `Mode`                  | The mode in use (explicit or detected)                                |
| `safeParse(schema, input, context?)` | `ParseResult<Infer<S>>` | `{ ok, data, issues }`; never throws                                  |
| `parse(schema, input, context?)`     | `Infer<S>`              | `data`; throws `DriftError` in strict mode on any non-`aliased` issue |
| `serialize(schema, value, options?)` | `unknown`               | JSON-ready value; `options.keyStyle` as above                         |
| `registerAliases(map)`               | `void`                  | Adds runtime aliases, `{ "Schema.field": string[] }`                  |
| `clearAliases()`                     | `void`                  | Removes all runtime aliases                                           |
| `getIssuesSummary()`                 | `IssuesSummary`         | `{ total, byKind, entries }` for everything this guard has seen       |

### Result types

```ts
interface ParseResult<T> {
  ok: boolean; // false only if a required field was missing or invalid with no default
  data: T;
  issues: Issue[];
}

interface FetchResult<T> extends ParseResult<T> {
  response: Response | null; // null if the request itself failed
}

interface RemoteAliasesResult {
  ok: boolean;
  registered: number; // number of "Schema.field" entries registered
  issues: Issue[];
}

interface ResolvedKey {
  key: string; // the raw key chosen
  via: "exact" | "alias" | "normalized" | "runtime";
  candidates: string[]; // every key that matched at that step; more than one means ambiguity
}
```

All other exported types (`Schema`, `FieldOptions`, `GuardConfig`, `Issue`, `IssueKind`,
`Mode`, `KeyStyle`, `DriftContext`, `ParseContext`, `SerializeOptions`, `IssuesSummary`,
`IssueSummaryEntry`, `EnumOptions`, `ObjectOptions`, `InferShape`) are available from the
package root for typing your own helpers.

### Package entry points

| Import                           | File                                                     |
| -------------------------------- | -------------------------------------------------------- |
| `import ... from "driftshield"`  | `dist/index.js` (ESM)                                    |
| `require("driftshield")`         | `dist/index.cjs` (CJS)                                   |
| `<script>` tag (unpkg, jsDelivr) | `dist/index.global.js` (IIFE, sets `window.DriftShield`) |

The package is marked `sideEffects: false`, so bundlers can drop anything you do not import.

## How it prevents crashes

1. **Key resolution.** Renamed keys (`email_address`, `EmailAddress`, `emailaddress`) still land
   in `emailAddress`, through declared aliases, normalisation or runtime aliases.
2. **Coercion.** `"42"` becomes `42`, `"true"` becomes `true`, a single object becomes a one-item
   array, `null` arrays become `[]` and epoch numbers become `Date`s.
3. **Typed fallbacks.** Anything still unusable becomes a default, `undefined`, `null` or a typed
   empty value, built field by field for nested objects. Your code always gets data that matches
   its type.
4. **No throws in production.** In `safe` mode nothing throws. That covers cyclic input, hostile
   proxies, throwing `transform`/`validate`/`custom` callbacks, invalid JSON, HTTP errors and
   failing `onDrift` handlers.
5. **Visibility.** Every deviation is an `Issue` with a path, reported once through `onDrift` and
   counted in `getIssuesSummary()`. `strict` mode makes drift fail loudly in development and
   tests, so it is fixed before release.

## Limitations

- Schemas cannot reference themselves (no recursive or lazy schemas yet), so tree-shaped data
  such as nested comments needs `d.any()` or `d.custom()` below a fixed depth.
- Runtime aliases only apply to object schemas declared with a `name`.
- Two declared fields whose names normalise to the same key (for example `userId` and `user_id`)
  compete for a drifted key. Only exact names are protected from each other.
- Default mode detection relies on `process.env.NODE_ENV`. If your bundler does not replace it,
  the default is `safe`; set `mode` explicitly when it matters.

## License

MIT
