export { DriftShieldPlugin, GuardKey, useGuard } from "./plugin";
export type { DriftShieldPluginOptions } from "./plugin";
export { useParsed } from "./useParsed";
export type { UseParsedReturn } from "./useParsed";
export { SafeFetchError, useSafeFetch } from "./useSafeFetch";
export type {
  SafeFetchErrorKind,
  SafeFetchOptions,
  SafeFetchStatus,
  UseSafeFetchReturn,
} from "./useSafeFetch";
export { DriftBoundary } from "./DriftBoundary";
export type { DriftFallbackSlotProps } from "./DriftBoundary";
export { isDriftError } from "./strict";

// Re-exported from the core for convenience.
export { createGuard, d, DriftError } from "driftshield";
export type {
  Guard,
  GuardConfig,
  Infer,
  Issue,
  ParseContext,
  ParseResult,
  Schema,
} from "driftshield";
