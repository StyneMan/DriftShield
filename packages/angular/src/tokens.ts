import { InjectionToken } from "@angular/core";
import type { Guard } from "driftshield";

/** The guard provided by `provideDriftShield`. `inject(DRIFT_SHIELD)` returns it. */
export const DRIFT_SHIELD = new InjectionToken<Guard>("DRIFT_SHIELD");

/** Settings of `DriftShieldService` itself, separate from the guard's. */
export interface DriftShieldServiceOptions {
  /** How many recent issues the `issues` signal keeps. Default 50; 0 turns recording off. */
  maxIssues?: number;
}

/** Internal: options for `DriftShieldService`. */
export const DRIFT_SHIELD_SERVICE_OPTIONS = new InjectionToken<DriftShieldServiceOptions>(
  "DRIFT_SHIELD_SERVICE_OPTIONS",
);
