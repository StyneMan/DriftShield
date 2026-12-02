# driftshield

Stop frontend apps from crashing when a backend API changes the shape of its JSON.

Your code reads `user.emailAddress`. One day the API sends `email_address`, the next week
`emailaddress`. Without protection `user.emailAddress.toLowerCase()` throws and the screen goes
blank. DriftShield resolves the drifted key, keeps your data typed, and tells you what changed.

- Zero runtime dependencies, ~5 kB min+gzip (CI fails above 6 kB)
- ESM, CJS and a `<script>` build (`window.DriftShield`)
- Fully typed: `Infer<typeof Schema>` gives you the parsed type

## Install

```sh
pnpm add driftshield   # or npm install driftshield / yarn add driftshield
```

Or with a plain script tag:

```html
<script src="https://unpkg.com/driftshield/dist/index.global.js"></script>
<script>
  const { createGuard, d } = window.DriftShield;
</script>
```

## Quick start

```ts
import { createGuard, d, safeFetch, type Infer } from "driftshield";

const User = d.object(
  {
    id: d.int(),
    emailAddress: d.string({ aliases: ["mail"] }),
    role: d.enum(["admin", "viewer"], { fallback: "viewer" }),
    tags: d.array(d.string(), { optional: true }),
    createdAt: d.date({ optional: true }),
  },
  { name: "User" },
);
type User = Infer<typeof User>;

const guard = createGuard({
  onDrift: (issue, ctx) =>
    console.warn(`[drift] ${ctx.schemaName}.${issue.path}: ${issue.message}`),
});

// All three payloads give user.emailAddress === "a@b.com"
guard.parse(User, { id: 1, emailAddress: "a@b.com" });
guard.parse(User, { id: 1, email_address: "a@b.com" });
guard.parse(User, { id: 1, emailaddress: "a@b.com" });

// Straight from the network, never throws:
const { ok, data, issues } = await safeFetch(guard, User, "/api/me");
```

## API reference

### Schema builder `d`

| Builder                       | Parses to            | Notes                                                         |
| ----------------------------- | -------------------- | ------------------------------------------------------------- |
| `d.string(opts?)`             | `string`             | numbers and booleans coerced with `String()`                  |
| `d.number(opts?)`             | `number`             | numeric strings (`"12"`, `" 7 "`) coerced; NaN invalid        |
| `d.int(opts?)`                | `number`             | as `number`, then must be whole                               |
| `d.boolean(opts?)`            | `boolean`            | `"true"/"false"`, `"yes"/"no"`, `1/0`, `"1"/"0"`              |
| `d.date(opts?)`               | `Date`               | ISO-8601 (no zone = UTC), epoch ms (> 1e11) or epoch s        |
| `d.enum(values, opts?)`       | union of `values`    | case-insensitive; `fallback` for unknown values               |
| `d.literal(value, opts?)`     | the literal          |                                                               |
| `d.object(shape, opts?)`      | object               | `name` (for reports and runtime aliases), `reportUnknownKeys` |
| `d.array(item, opts?)`        | `T[]`                | a single value is wrapped; `null` becomes `[]`                |
| `d.record(value, opts?)`      | `Record<string, T>`  |                                                               |
| `d.union([a, b, ...], opts?)` | union                | first exact match, else first match with coercion             |
| `d.any(opts?)`                | `unknown`            | accepts anything, including `null`                            |
| `d.custom(parser, opts?)`     | parser's return type | throwing from `parser` marks the value invalid                |

Options accepted by every builder:

| Option      | Effect                                                                        |
| ----------- | ----------------------------------------------------------------------------- |
| `aliases`   | other wire keys for this field                                                |
| `default`   | value used when missing or invalid; removes `undefined` from the type         |
| `optional`  | missing is fine; type becomes `T \| undefined`                                |
| `nullable`  | `null` is accepted; type becomes `T \| null`                                  |
| `coerce`    | lossless conversions (default `true`, or the guard's `coerce`)                |
| `transform` | `(value) => value`, runs after conversion                                     |
| `validate`  | `(value) => boolean`, runs after `transform`; `false` makes the value invalid |

### `createGuard(config?)`

```ts
createGuard({
  mode?: "safe" | "strict" | "report-only", // default: strict if NODE_ENV is test/development, else safe
  onDrift?: (issue, context) => void,        // once per unique (schemaName, path, kind)
  reportUnknownKeys?: boolean,               // default false
  coerce?: boolean,                          // default true
});
```

Returns a `Guard`:

| Method                                   | Description                                                                                      |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `safeParse(schema, input, context?)`     | `{ ok, data, issues }`. Never throws.                                                            |
| `parse(schema, input, context?)`         | Returns `data`. In `strict` mode throws `DriftError` on any non-`aliased` issue.                 |
| `serialize(schema, value, { keyStyle })` | Back to wire JSON. `keyStyle`: `camel`, `snake`, `kebab`, `as-declared` (default), `as-received` |
| `registerAliases(map)`                   | Runtime aliases, e.g. `{ "User.emailAddress": ["mail_addr"] }`                                   |
| `clearAliases()`                         | Removes all runtime aliases                                                                      |
| `getIssuesSummary()`                     | `{ total, byKind, entries }` across every parse                                                  |
| `mode`                                   | The resolved mode                                                                                |

`context` is `{ schemaName?, url? }` and is forwarded to `onDrift`.

**Modes**

- `safe`: never throws. `ok` is false only when a required field was missing or invalid with no default.
- `strict`: `parse` throws `DriftError` (with `.issues`) when anything other than an `aliased` key is found.
- `report-only`: like `safe`, but a value that fails coercion is kept raw in `data`.

### Issues

```ts
interface Issue {
  path: string; // "user.roles[2]"
  kind:
    | "aliased"
    | "normalized"
    | "runtime_alias"
    | "missing"
    | "defaulted"
    | "coerced"
    | "invalid"
    | "ambiguous"
    | "unknown_key";
  expected?: string;
  receivedKey?: string;
  receivedType?: string;
  message: string;
}
```

### Network helpers

- `safeFetch(guard, schema, input, init?)` → `Promise<{ ok, data, issues, response }>`. Uses the
  global `fetch`. Network errors, non-2xx statuses and invalid JSON become `invalid` issues and
  typed empty `data`; `response` is `null` if the request itself failed. `{ url }` is passed to
  `onDrift`.
- `loadRemoteAliases(guard, url, init?)` → `Promise<{ ok, registered, issues }>`. Fetches a
  JSON map of runtime aliases and registers the valid entries. Never throws.

### Helpers

- `normalizeKey(key)`: NFKC, lower-case, strip `_ - .` and whitespace.
- `resolveKey(obj, fieldName, aliases?, runtimeAliases?)`: `{ key, via, candidates }` or `undefined`.
- `DriftError`: `Error` subclass with `.issues` and `.schemaName`.

## How it prevents crashes

1. **Key resolution.** Each field is looked up by exact key, then declared aliases, then a
   normalised match (`emailAddress` = `email_address` = `EmailAddress` = `emailaddress`), then
   runtime aliases loaded from remote config. Renamed fields keep flowing into the same property.
2. **Coercion.** `"42"` becomes `42`, `"true"` becomes `true`, a single object becomes a
   one-item array, `null` arrays become `[]`, epoch numbers become `Date`s.
3. **Typed fallbacks.** Anything still unusable becomes the field's default, `undefined` for
   optional fields, or a typed empty value (`""`, `0`, `false`, `[]`, `{}`, the epoch for dates),
   built field by field for nested objects. `user.address.city.toUpperCase()` keeps working.
4. **No throws in production.** In `safe` mode parsing never throws, including on cyclic input,
   hostile proxies, failing `transform`/`validate` callbacks, bad JSON or HTTP errors.
5. **Visibility.** Every deviation is an `Issue` with a path, reported once per guard through
   `onDrift`, so you can fix the contract before it matters. `strict` mode makes drift fail
   loudly in development and tests.

## Limitations

- Schemas cannot be recursive (no lazy/self-referencing schemas yet).
- Runtime aliases apply only to objects declared with a `name`.
- Two declared fields whose names normalise to the same key compete for the same raw key; only
  exact names are protected from each other.
