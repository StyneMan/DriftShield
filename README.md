# DriftShield

DriftShield keeps frontend apps (web and mobile) running when a backend API changes the shape of
its JSON, for example renaming `emailAddress` to `email_address` and then to `emailaddress`.

| Package                                                 | Status    |
| ------------------------------------------------------- | --------- |
| [`driftshield`](packages/core) (core)                   | available |
| [`driftshield-react`](packages/react) (React)           | available |
| [`driftshield-vue`](packages/vue) (Vue 3, Nuxt)         | available |
| [`driftshield-angular`](packages/angular) (Angular 17+) | available |
| [`driftshield-react-native`](packages/react-native)     | available |
| Dart, Flutter: [driftshield-dart][dart]                 | available |

[dart]: https://github.com/StyneMan/driftshield-dart

- [`conformance/`](conformance): language-neutral test cases every implementation must pass.
- [`examples/vanilla`](examples/vanilla): live drift demo.
- [`examples/react`](examples/react): React profile screen with `useSafeFetch` and TanStack Query.
- [`examples/vue`](examples/vue): the same profile screen in Vue 3 with `<script setup>`.
- [`examples/angular`](examples/angular): the same screen in Angular with standalone components,
  signals and the `HttpClient` interceptor.
- [`examples/react-native`](examples/react-native): an Expo app where a renamed field is fixed
  with remote aliases, without a rebuild.

## Development

```sh
pnpm install
pnpm build        # every package
pnpm lint
pnpm typecheck
pnpm test
pnpm size         # core bundle budget (6 kB min+gzip)
pnpm format:check
pnpm changeset    # describe your change for the next release
```

## License

MIT
