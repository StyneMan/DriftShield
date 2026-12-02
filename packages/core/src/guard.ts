import { emptyOf, parseField, type ParseState } from "./parse";
import { serializeValue } from "./serialize";
import type {
  DriftContext,
  Infer,
  Issue,
  IssueKind,
  Mode,
  ParseContext,
  ParseResult,
  Schema,
  SerializeOptions,
} from "./types";
import { errorMessage } from "./util";

// Local declaration so the core needs no Node typings; access is guarded at runtime.
declare const process: { env: Record<string, string | undefined> };

/** Configuration for `createGuard`. */
export interface GuardConfig {
  /** Defaults to "strict" when NODE_ENV is "test" or "development", else "safe". */
  mode?: Mode;
  /** Called once per unique (schemaName, path, kind) for the lifetime of the guard. */
  onDrift?: (issue: Issue, context: DriftContext) => void;
  /** Report keys that no field consumed as "unknown_key". Default false. */
  reportUnknownKeys?: boolean;
  /** Default coercion setting for fields without their own `coerce`. Default true. */
  coerce?: boolean;
}

/** Aggregated count for one (schemaName, path, kind). */
export interface IssueSummaryEntry {
  schemaName: string;
  path: string;
  kind: IssueKind;
  count: number;
  lastMessage: string;
}

/** Everything a guard has seen since it was created. */
export interface IssuesSummary {
  total: number;
  byKind: Partial<Record<IssueKind, number>>;
  entries: IssueSummaryEntry[];
}

/** A configured DriftShield instance. */
export interface Guard {
  readonly mode: Mode;
  /** Parses without ever throwing. */
  safeParse<S extends Schema>(
    schema: S,
    input: unknown,
    context?: ParseContext,
  ): ParseResult<Infer<S>>;
  /** Parses and returns data. In strict mode throws `DriftError` on any non-"aliased" issue. */
  parse<S extends Schema>(schema: S, input: unknown, context?: ParseContext): Infer<S>;
  /** Converts a parsed value back to wire JSON (a plain JSON-compatible value). */
  serialize<S extends Schema>(schema: S, value: Infer<S>, options?: SerializeOptions): unknown;
  /** Adds runtime aliases keyed by `"SchemaName.field"`. Merges with existing entries. */
  registerAliases(map: Readonly<Record<string, readonly string[]>>): void;
  /** Removes every runtime alias. */
  clearAliases(): void;
  /** Counts of every issue seen by this guard. */
  getIssuesSummary(): IssuesSummary;
}

/** Thrown by `parse` in strict mode. Carries every issue found. */
export class DriftError extends Error {
  readonly issues: Issue[];
  readonly schemaName: string;

  constructor(issues: Issue[], schemaName = "anonymous") {
    const shown = issues.slice(0, 3).map((i) => `${i.kind} at ${i.path || "<root>"}`);
    if (issues.length > 3) shown.push(`+${issues.length - 3} more`);
    super(`API drift in ${schemaName}: ${shown.join("; ")}`);
    this.name = "DriftError";
    this.issues = issues;
    this.schemaName = schemaName;
  }
}

/** Internal hooks used by `safeFetch` and `loadRemoteAliases`. Not part of the public API. */
export interface GuardInternals {
  report(issues: Issue[], context: DriftContext): void;
}

export const internals = new WeakMap<Guard, GuardInternals>();

function defaultMode(): Mode {
  try {
    const env = process.env.NODE_ENV;
    return env === "test" || env === "development" ? "strict" : "safe";
  } catch {
    return "safe";
  }
}

/** Name used for reporting: explicit context name, object schema name, or "anonymous". */
export function schemaNameOf(schema: Schema, context?: ParseContext): string {
  return context?.schemaName ?? (schema.kind === "object" ? schema.name : undefined) ?? "anonymous";
}

/** Creates a guard that parses API data, reports drift and serialises values back. */
export function createGuard(config: GuardConfig = {}): Guard {
  const mode = config.mode ?? defaultMode();
  const aliases = new Map<string, string[]>();
  const seenKeys = new WeakMap<Schema, Map<string, string>>();
  const entries = new Map<string, IssueSummaryEntry>();

  function report(issues: Issue[], context: DriftContext): void {
    for (const issue of issues) {
      const id = `${context.schemaName}\u0000${issue.path}\u0000${issue.kind}`;
      const entry = entries.get(id);
      if (entry) {
        entry.count++;
        entry.lastMessage = issue.message;
        continue;
      }
      entries.set(id, {
        schemaName: context.schemaName,
        path: issue.path,
        kind: issue.kind,
        count: 1,
        lastMessage: issue.message,
      });
      try {
        config.onDrift?.(issue, context);
      } catch (e) {
        console.error("DriftShield: onDrift threw", e);
      }
    }
  }

  function safeParse<S extends Schema>(
    schema: S,
    input: unknown,
    context?: ParseContext,
  ): ParseResult<Infer<S>> {
    const st: ParseState = {
      issues: [],
      fatal: false,
      reportOnly: mode === "report-only",
      coerce: config.coerce ?? true,
      noCoerce: false,
      reportUnknownKeys: config.reportUnknownKeys ?? false,
      aliases,
      seenKeys,
      stack: new Set(),
      why: "",
    };
    let data: unknown;
    try {
      data = parseField(schema, input, "", st);
    } catch (e) {
      // Only reachable through hostile input such as throwing getters or proxies.
      st.fatal = true;
      st.issues.push({ path: "", kind: "invalid", message: `Parse failed: ${errorMessage(e)}` });
      data = emptyOf(schema);
    }
    const name = schemaNameOf(schema, context);
    report(st.issues, context?.url ? { schemaName: name, url: context.url } : { schemaName: name });
    return { ok: !st.fatal, data: data as Infer<S>, issues: st.issues };
  }

  const guard: Guard = {
    mode,
    safeParse,
    parse(schema, input, context) {
      const result = safeParse(schema, input, context);
      if (mode === "strict" && result.issues.some((i) => i.kind !== "aliased")) {
        throw new DriftError(result.issues, schemaNameOf(schema, context));
      }
      return result.data;
    },
    serialize(schema, value, options) {
      return serializeValue(schema, value, options?.keyStyle ?? "as-declared", seenKeys);
    },
    registerAliases(map) {
      for (const [key, list] of Object.entries(map)) {
        if (!Array.isArray(list)) continue;
        const merged = aliases.get(key) ?? [];
        for (const alias of list) {
          if (typeof alias === "string" && !merged.includes(alias)) merged.push(alias);
        }
        aliases.set(key, merged);
      }
    },
    clearAliases() {
      aliases.clear();
    },
    getIssuesSummary() {
      const list = [...entries.values()].map((e) => ({ ...e }));
      const byKind: Partial<Record<IssueKind, number>> = {};
      let total = 0;
      for (const e of list) {
        byKind[e.kind] = (byKind[e.kind] ?? 0) + e.count;
        total += e.count;
      }
      return { total, byKind, entries: list };
    },
  };
  internals.set(guard, { report });
  return guard;
}
