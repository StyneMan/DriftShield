---
"driftshield-angular": minor
---

First release of the Angular bindings: `provideDriftShield` (with the `DRIFT_SHIELD` token and an
optional `DriftShieldModule.forRoot`), `DriftShieldService` with an `issues` signal for dev
panels, the functional `driftShieldInterceptor` driven by the `DRIFT_SCHEMA` context token and
`withSchema`, the typed `getSafe` helper, and the `parseWith` / `parseWithGuard` RxJS operators.
Built with ng-packagr (Angular Package Format, partial compilation).
