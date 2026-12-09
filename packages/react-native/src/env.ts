import type { Guard } from "driftshield";
import { useGuard } from "driftshield-react";

/** React Native's `__DEV__`, read on every call. False where it is not defined. */
export function isDev(): boolean {
  return typeof __DEV__ !== "undefined" && __DEV__ === true;
}

/** The provider's guard, or null outside `<DriftShieldProvider>`. Always calls the same hooks. */
export function useOptionalGuard(): Guard | null {
  try {
    return useGuard();
  } catch {
    return null;
  }
}
