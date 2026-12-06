import { createGuard, type Guard, type GuardConfig } from "driftshield";
import { hasInjectionContext, inject, type App, type InjectionKey } from "vue";

declare module "vue" {
  interface ComponentCustomProperties {
    /** The guard installed by `DriftShieldPlugin`. */
    $driftShield: Guard;
  }
}

/** Key the plugin provides the guard under. `inject(GuardKey)` works anywhere below the app. */
export const GuardKey: InjectionKey<Guard> = Symbol("driftshield-guard");

/** Pass an existing guard, or a `GuardConfig` to create one. */
export type DriftShieldPluginOptions = { guard: Guard } | GuardConfig;

/**
 * `app.use(DriftShieldPlugin, { guard })` or `app.use(DriftShieldPlugin, config)`.
 * Provides the guard to every component and sets `app.config.globalProperties.$driftShield`.
 */
export const DriftShieldPlugin = {
  install(app: App, options: DriftShieldPluginOptions = {}): void {
    const guard = "guard" in options ? options.guard : createGuard(options);
    app.provide(GuardKey, guard);
    app.config.globalProperties.$driftShield = guard;
  },
};

/** Returns the guard provided by `DriftShieldPlugin`. Throws when it is not installed. */
export function useGuard(): Guard {
  if (!hasInjectionContext()) {
    throw new Error(
      "driftshield-vue: useGuard() must be called inside setup() (or a function setup() calls), " +
        "or inside app.runWithContext().",
    );
  }
  const guard = inject(GuardKey, null);
  if (!guard) {
    throw new Error(
      "driftshield-vue: no guard found. Install the plugin with " +
        "app.use(DriftShieldPlugin, { mode: ... }) or app.use(DriftShieldPlugin, { guard }).",
    );
  }
  return guard;
}
