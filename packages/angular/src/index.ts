export { DriftShieldModule, provideDriftShield } from "./provider";
export type { DriftShieldOptions } from "./provider";
export { DRIFT_SHIELD } from "./tokens";
export type { DriftShieldServiceOptions } from "./tokens";
export { DriftShieldService } from "./service";
export type { RecordedIssue } from "./service";
export { DRIFT_SCHEMA, driftShieldInterceptor, getSafe, withSchema } from "./http";
export type { GetSafeOptions } from "./http";
export { parseWith, parseWithGuard } from "./operators";
export { isDriftError } from "./util";

// Re-exported from the core for convenience.
export { createGuard, d, DriftError } from "driftshield";
export type {
  Guard,
  GuardConfig,
  Infer,
  Issue,
  Mode,
  ParseContext,
  ParseResult,
  Schema,
} from "driftshield";
