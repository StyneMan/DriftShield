# DriftShield React Native example

An Expo (TypeScript) app with a profile screen backed by a mock API whose email key keeps
changing:

| Response | Email key       | Handled by                                |
| -------- | --------------- | ----------------------------------------- |
| 1st      | `emailAddress`  | exact match                               |
| 2nd      | `email_address` | normalisation                             |
| 3rd      | `emailaddress`  | normalisation                             |
| 4th      | `mail_addr`     | nothing, until the remote aliases have it |

The screen calls `profile.emailAddress.toLowerCase()`, which would crash on the raw JSON for
three responses out of four. With DriftShield it never crashes. On the `mail_addr` response
the email is missing and the screen says so, and the dev panel shows `missing User.emailAddress`.

## The fix without a rebuild

The "Remote aliases" card shows the alias JSON on the (mock) server, initially `{}`.

1. Tap **Publish {"User.emailAddress":["mail_addr"]} on the server**. This edits the JSON on the
   server; nothing in the app changes.
2. Tap **Refresh aliases now**, or wait: the app refreshes every 30 seconds and whenever it
   comes back to the foreground.
3. The status reads `ready (remote, 1 entry)` and the email now shows on every response,
   including `mail_addr`. Same bundle, no reload.

The map is cached in AsyncStorage, so after a restart the fix applies before the network
answers.

To try it with a real server, put a JSON file somewhere you can edit (a gist's raw URL, a bucket
object) and start with `EXPO_PUBLIC_ALIASES_URL=https://… npx expo start`. Edit the file, bring
the app back to the foreground, and the email reappears.

## Run it

```sh
pnpm install
pnpm --filter driftshield --filter driftshield-react --filter driftshield-react-native build
cd examples/react-native
npx expo start
```

Then press `a` for an Android emulator, `i` for the iOS simulator, or scan the QR code with
Expo Go.

Other commands, from this folder:

```sh
npx expo export --platform android   # bundle for Android (Hermes bytecode) into dist/
pnpm test                            # Jest (jest-expo): drives the whole flow above
pnpm typecheck
pnpm lint
```

## Files

- `App.tsx`: the guard, `DriftShieldProvider`, and the three parts of the screen.
- `src/ProfileScreen.tsx`: `useSafeFetch(User, PROFILE_URL)`, refetching every 3 seconds.
- `src/RemoteAliasesCard.tsx`: `useRemoteAliases` and the mock server controls.
- `src/mockServer.ts`: the mock API (profile and alias JSON) served through a custom `fetch`.
- `src/schemas.ts`: the `User` schema. Its name is what alias keys refer to (`User.emailAddress`).
- `metro.config.js`: resolves `react`, `react-native` and the optional native modules from this
  app, as they would be for an app installing the package from npm. NetInfo is deliberately not
  installed here, which shows that apps without it still bundle.
- `test/app.test.tsx`: the rotation, the missing email, the server-side fix and the recovery.
