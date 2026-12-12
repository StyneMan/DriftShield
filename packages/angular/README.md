# driftshield-angular

Angular bindings for [DriftShield](https://github.com/StyneMan/DriftShield/tree/main/packages/core): keep screens rendering when a backend API changes
the shape of its JSON. Standalone APIs, a functional `HttpClient` interceptor, RxJS operators and
a signal of recent drift for a dev panel.

```ts
// main.ts
bootstrapApplication(App, {
  providers: [
    provideDriftShield({ mode: "safe" }),
    provideHttpClient(withInterceptors([driftShieldInterceptor])),
  ],
});
```

```ts
import { HttpClient } from "@angular/common/http";
import { inject } from "@angular/core";
import { d, withSchema, type Infer } from "driftshield-angular";

const User = d.object(
  { id: d.int(), name: d.string(), emailAddress: d.string() },
  { name: "User" },
);

export class UserApi {
  private readonly http = inject(HttpClient);

  // Works whether the API sends emailAddress, email_address or emailaddress.
  load() {
    return this.http.get<Infer<typeof User>>("/api/user", { context: withSchema(User) });
  }
}
```

## Install

```sh
npm install driftshield-angular
```

Peer dependencies: `@angular/core` and `@angular/common` `>= 17`, `rxjs >= 7.8`. The core
(`driftshield`) is installed for you, and `d`, `Infer`, `createGuard` and `DriftError` are
re-exported. The package is in the Angular Package Format, partially compiled, so the Angular CLI
links it for whatever Angular version the app uses.

## API

### `provideDriftShield(options?)`

```ts
provideDriftShield({ guard }); // an existing guard from createGuard()
provideDriftShield({ mode: "safe", onDrift }); // a GuardConfig: a guard is created
provideDriftShield(); // a guard with default settings
provideDriftShield({ mode: "safe", maxIssues: 100 }); // also sizes the issues signal
```

Returns `EnvironmentProviders` (from `makeEnvironmentProviders`) that register the guard under the
`DRIFT_SHIELD` token (`InjectionToken<Guard>`) and a `DriftShieldService` bound to it. Add it to
the application providers. Added to a route's `providers`, that route gets its own guard and
service.

NgModule apps can use `imports: [DriftShieldModule.forRoot(options)]`, which does the same.

### `DriftShieldService`

`providedIn: "root"`. Injecting it without `provideDriftShield` throws an error that says what to
add.

| Member                                     | What it does                                                                 |
| ------------------------------------------ | ---------------------------------------------------------------------------- |
| `safeParse(schema, input, context?)`       | `guard.safeParse`; never throws. Records the issues.                         |
| `parse(schema, input, context?)`           | `guard.parse`; in strict mode throws `DriftError`. Records the issues.       |
| `serialize(schema, value, options?)`       | `guard.serialize`: a parsed value back to wire JSON.                         |
| `registerAliases(map)`                     | `guard.registerAliases`: runtime aliases keyed by `"Schema.field"`.          |
| `issues: Signal<readonly RecordedIssue[]>` | Issues from recent parses, newest first, capped at `maxIssues` (default 50). |
| `clearIssues()`                            | Empties `issues`.                                                            |
| `guard`, `mode`                            | The underlying guard and its mode.                                           |

A `RecordedIssue` is an `Issue` plus `id` (use it to `track`), `schemaName`, `url` and `at`
(`Date.now()`). The interceptor and `parseWith` parse through the service, so their drift shows
up in `issues`. Every parse adds its issues: an endpoint that keeps drifting shows up each time.
For first-seen-only reporting use the guard's `onDrift`.

```ts
@Component({
  template: `@for (issue of drift.issues(); track issue.id) {
    <li>{{ issue.schemaName }} {{ issue.path }}: {{ issue.kind }}</li>
  }`,
})
export class DriftPanel {
  protected readonly drift = inject(DriftShieldService);
}
```

### `driftShieldInterceptor`, `DRIFT_SCHEMA` and `withSchema(schema, context?)`

```ts
provideHttpClient(withInterceptors([driftShieldInterceptor]));

http.get<Infer<typeof User>>("/api/user", { context: withSchema(User) });
```

`DRIFT_SCHEMA` is an `HttpContextToken<Schema | null>` (default `null`). `withSchema` returns a new
`HttpContext` with it set, or sets it on the `context` you pass (which is changed) and returns it.

For a request that carries a schema, the interceptor parses the `HttpResponse` body through
`DriftShieldService` with `{ url }` (the URL with params) as context, and replaces the body with
the parsed data (`response.clone({ body })`).

- **Safe and report-only mode:** drift never becomes an error. The body is always the parsed
  value, with defaults for whatever could not be recovered.
- **Strict mode:** drift (any issue other than `aliased`) fails the request with the `DriftError`.
- Requests without a schema, HTTP errors and non-response events pass through untouched.
- Put it before interceptors that answer requests themselves (mock backends, caches) so it sees
  their responses.

`http.get<T>` only states the type; the interceptor is what makes the body match it.

### `getSafe(http, url, schema, options?)`

`GET` with `withSchema(schema)`, emitting the whole parse result:
`Observable<ParseResult<Infer<S>>>`, that is `{ data, issues, ok }`.

```ts
getSafe(this.http, "/api/user", User).subscribe(({ data, issues, ok }) => {
  if (!ok) console.warn("User came back incomplete", issues);
  this.user.set(data);
});
```

`ok` is false when a required field could not be recovered; `data` is still filled in. Options:
`headers`, `params`, `withCredentials` and `context` (copied, never changed). It relies on
`driftShieldInterceptor`; without it the observable fails with an error saying so. In strict mode
drift fails it with the `DriftError`.

### `parseWith(schema, context?)` and `parseWithGuard(guard, schema, context?)`

RxJS operators for code that does not use the interceptor:

```ts
export class UserApi {
  private readonly http = inject(HttpClient);
  private readonly parseUser = parseWith(User); // field initialiser: an injection context

  load() {
    return this.http.get("/api/user").pipe(this.parseUser); // emits { data, issues, ok }
  }
}
```

`parseWith` resolves `DriftShieldService` with `inject()`, so call it in an injection context (a
constructor, a field initialiser, `runInInjectionContext`); elsewhere it throws Angular's
`NG0203`. Its issues are recorded in `issues`. `parseWithGuard` takes the guard and works
anywhere. Both use `safeParse`, so they never throw, whatever the mode.

### `isDriftError(error)`

True for a `DriftError`, also one from a second copy of the core where `instanceof` fails.

## Strict mode in tests

The core defaults to strict mode when `NODE_ENV` is `"test"` or `"development"`. Pass
`{ mode: "safe" }` to `provideDriftShield` in tests that should see the production behaviour.

## Example

[`examples/angular`](https://github.com/StyneMan/DriftShield/tree/main/examples/angular) has a profile screen against a drifting in-memory
backend and a dev-only drift panel bound to the `issues` signal.
