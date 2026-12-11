# DriftShield conformance suite

Language-neutral test cases that every DriftShield implementation (TypeScript, Dart, ...) must
pass. The schemas used by the cases are described in
[`reference-schemas.md`](./reference-schemas.md).

## Case format

```jsonc
{
  "name": "drift: email_address (snake_case)",
  "tags": ["nfkc"], // optional, see "Tags" below
  "schema": "User", // User | Order | Settings
  "options": { "mode": "report-only", "reportUnknownKeys": true }, // optional guard config
  "runtimeAliases": { "User.emailAddress": ["contact"] }, // optional, registered first
  "input": { "id": 1, "email_address": "a@b.com" },
  "expected": {
    "ok": true,
    "data": { "id": 1, "emailAddress": "a@b.com", "role": "viewer", "active": true },
    "issueKinds": ["normalized"],
  },
}
```

## How a runner checks a case

1. Create a fresh guard with `options` (mode defaults to `safe` for the suite).
2. Register `runtimeAliases` if present.
3. Call `safeParse(schema, input)`.
4. Compare `ok` exactly.
5. Convert `data` to JSON (dates as ISO-8601 UTC strings with milliseconds, undefined keys
   removed) and compare it structurally with `expected.data`.
6. Compare the issue kinds as a **sorted multiset** with `expected.issueKinds` (order in the
   file is informative only).

## Tags

A case may carry `tags` naming an optional capability it depends on. Implementations that
support the capability must pass the case; one that does not may skip exactly the cases with
that tag, and must document the gap.

| Tag    | Capability                                            | Skipped by            |
| ------ | ----------------------------------------------------- | --------------------- |
| `nfkc` | Unicode NFKC normalisation of keys before comparison. | Dart (no NFKC in SDK) |

The TypeScript runner is
[`packages/core/test/conformance.test.ts`](../packages/core/test/conformance.test.ts).

## Other implementations

This folder is the source of truth. The Dart implementation lives in
[driftshield-dart](https://github.com/StyneMan/driftshield-dart), which keeps a copy of
`cases.json` and `reference-schemas.md` and checks weekly that it matches `main` here. After
changing either file, copy it to that repository.
