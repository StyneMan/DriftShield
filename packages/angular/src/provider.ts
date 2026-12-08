import {
  makeEnvironmentProviders,
  NgModule,
  type EnvironmentProviders,
  type ModuleWithProviders,
} from "@angular/core";
import { createGuard, type Guard, type GuardConfig } from "driftshield";
import { DriftShieldService } from "./service";
import {
  DRIFT_SHIELD,
  DRIFT_SHIELD_SERVICE_OPTIONS,
  type DriftShieldServiceOptions,
} from "./tokens";

/** Pass an existing guard, or a `GuardConfig` to create one; either can add service settings. */
export type DriftShieldOptions = ({ guard: Guard } | GuardConfig) & DriftShieldServiceOptions;

/**
 * Registers a guard under `DRIFT_SHIELD`, plus the `DriftShieldService` bound to it.
 *
 * ```ts
 * bootstrapApplication(App, {
 *   providers: [
 *     provideDriftShield({ mode: "safe" }),
 *     provideHttpClient(withInterceptors([driftShieldInterceptor])),
 *   ],
 * });
 * ```
 *
 * Usually added once, in the application providers. Added to a route's `providers` instead, that
 * route's components get their own guard and service.
 */
export function provideDriftShield(options: DriftShieldOptions = {}): EnvironmentProviders {
  const { maxIssues, ...rest } = options;
  return makeEnvironmentProviders([
    {
      provide: DRIFT_SHIELD,
      // The guard is created lazily, once per injector.
      useFactory: (): Guard => ("guard" in rest ? rest.guard : createGuard(rest)),
    },
    { provide: DRIFT_SHIELD_SERVICE_OPTIONS, useValue: { maxIssues } },
    DriftShieldService,
  ]);
}

/**
 * Optional NgModule wrapper for apps that are not standalone yet:
 * `imports: [DriftShieldModule.forRoot({ mode: "safe" })]`. Same as `provideDriftShield`.
 */
@NgModule()
export class DriftShieldModule {
  static forRoot(options: DriftShieldOptions = {}): ModuleWithProviders<DriftShieldModule> {
    return { ngModule: DriftShieldModule, providers: [provideDriftShield(options)] };
  }
}
