import { inject, Injectable, signal, type Signal } from "@angular/core";
import {
  DriftError,
  type Guard,
  type Infer,
  type Issue,
  type Mode,
  type ParseContext,
  type ParseResult,
  type Schema,
  type SerializeOptions,
} from "driftshield";
import {
  DRIFT_SHIELD,
  DRIFT_SHIELD_SERVICE_OPTIONS,
  type DriftShieldServiceOptions,
} from "./tokens";
import { schemaNameOf } from "./util";

/** An issue recorded by `DriftShieldService`, with where and when it was seen. */
export interface RecordedIssue extends Issue {
  /** Increasing per service; stable key for `@for (...; track issue.id)`. */
  id: number;
  schemaName: string;
  url?: string;
  /** `Date.now()` when the issue was recorded. */
  at: number;
}

const DEFAULT_MAX_ISSUES = 50;

/**
 * The guard from `provideDriftShield`, with every parse recorded in the `issues` signal.
 *
 * `driftShieldInterceptor` and `parseWith` parse through this service, so a dev panel bound to
 * `issues` sees their drift. Injecting it without `provideDriftShield` throws.
 */
@Injectable({ providedIn: "root" })
export class DriftShieldService {
  /** The underlying guard. */
  readonly guard: Guard;

  private readonly maxIssues: number;
  private nextId = 1;
  private readonly recorded = signal<readonly RecordedIssue[]>([]);

  /**
   * Issues from recent parses, newest first, capped at `maxIssues` (default 50). Every parse
   * adds its issues, so a polled endpoint that keeps drifting shows up repeatedly.
   */
  readonly issues: Signal<readonly RecordedIssue[]> = this.recorded.asReadonly();

  constructor() {
    const guard = inject(DRIFT_SHIELD, { optional: true });
    if (!guard) {
      throw new Error(
        "driftshield-angular: no guard provided. Add provideDriftShield() to your application " +
          "providers (or DriftShieldModule.forRoot() to an NgModule's imports).",
      );
    }
    this.guard = guard;
    const options: DriftShieldServiceOptions | null = inject(DRIFT_SHIELD_SERVICE_OPTIONS, {
      optional: true,
    });
    this.maxIssues = Math.max(0, options?.maxIssues ?? DEFAULT_MAX_ISSUES);
  }

  get mode(): Mode {
    return this.guard.mode;
  }

  /** `guard.safeParse`, recording the issues. Never throws. */
  safeParse<S extends Schema>(
    schema: S,
    input: unknown,
    context?: ParseContext,
  ): ParseResult<Infer<S>> {
    const result = this.guard.safeParse(schema, input, context);
    this.record(result.issues, schemaNameOf(schema, context), context?.url);
    return result;
  }

  /** `guard.parse`, recording the issues. In strict mode throws `DriftError` on drift. */
  parse<S extends Schema>(schema: S, input: unknown, context?: ParseContext): Infer<S> {
    const result = this.safeParse(schema, input, context);
    const error = this.strictError(schema, result, context);
    if (error) throw error;
    return result.data;
  }

  /** `guard.serialize`: a parsed value back to wire JSON. */
  serialize<S extends Schema>(schema: S, value: Infer<S>, options?: SerializeOptions): unknown {
    return this.guard.serialize(schema, value, options);
  }

  /** `guard.registerAliases`: adds runtime aliases keyed by `"SchemaName.field"`. */
  registerAliases(map: Readonly<Record<string, readonly string[]>>): void {
    this.guard.registerAliases(map);
  }

  /** Empties the `issues` signal. Does not touch the guard's own summary. */
  clearIssues(): void {
    this.recorded.set([]);
  }

  /**
   * The `DriftError` that `parse` would throw for `result`, or null. Same rule as the core: in
   * strict mode any issue other than "aliased" is drift.
   */
  strictError(
    schema: Schema,
    result: ParseResult<unknown>,
    context?: ParseContext,
  ): DriftError | null {
    if (this.guard.mode === "strict" && result.issues.some((i) => i.kind !== "aliased")) {
      return new DriftError([...result.issues], schemaNameOf(schema, context));
    }
    return null;
  }

  private record(issues: readonly Issue[], schemaName: string, url: string | undefined): void {
    if (issues.length === 0 || this.maxIssues === 0) return;
    const at = Date.now();
    const added = issues.map((issue): RecordedIssue => {
      const entry: RecordedIssue = { ...issue, id: this.nextId++, schemaName, at };
      if (url !== undefined) entry.url = url;
      return entry;
    });
    added.reverse();
    this.recorded.update((list) => [...added, ...list].slice(0, this.maxIssues));
  }
}
