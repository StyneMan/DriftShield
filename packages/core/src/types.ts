/** Every kind of drift DriftShield can detect and record. */
export type IssueKind =
  | "aliased"
  | "normalized"
  | "runtime_alias"
  | "missing"
  | "defaulted"
  | "coerced"
  | "invalid"
  | "ambiguous"
  | "unknown_key";

/** One observed difference between the declared schema and the received JSON. */
export interface Issue {
  /** Location in the parsed value, e.g. `user.roles[2]`. Empty string for the root. */
  path: string;
  kind: IssueKind;
  /** Human-readable description of the declared type. */
  expected?: string;
  /** Raw key the value was read from, when it differs from the declared one. */
  receivedKey?: string;
  /** Runtime type of the received value (`string`, `null`, `array`, ...). */
  receivedType?: string;
  message: string;
}

/**
 * Options shared by every schema builder.
 * `transform` and `validate` use method syntax so typed options stay assignable to untyped ones.
 */
export interface FieldOptions<T> {
  /** Extra wire keys accepted for this field. */
  aliases?: readonly string[];
  /** Value used when the field is missing or invalid. */
  default?: T;
  /** Missing (or invalid) values become `undefined` without failing the parse. */
  optional?: boolean;
  /** `null` is an accepted value. */
  nullable?: boolean;
  /** Allow lossless conversions such as `"12"` -> `12`. Defaults to the guard setting (true). */
  coerce?: boolean;
  /** Runs after a successful conversion. Throwing marks the value invalid. */
  transform?(value: T): T;
  /** Runs after `transform`. Returning false marks the value invalid. */
  validate?(value: T): boolean;
}

/** Values allowed in `d.literal`. */
export type Primitive = string | number | boolean | null;

/** Runtime description of a schema node (discriminated on `kind`). */
export type SchemaDef =
  | { readonly kind: "string" | "number" | "int" | "boolean" | "date" | "any" }
  | {
      readonly kind: "enum";
      readonly values: readonly (string | number)[];
      readonly fallback?: string | number;
    }
  | { readonly kind: "literal"; readonly value: Primitive }
  | {
      readonly kind: "object";
      readonly shape: Readonly<Record<string, Schema>>;
      readonly name?: string;
      readonly reportUnknownKeys?: boolean;
    }
  | { readonly kind: "array" | "record"; readonly item: Schema }
  | { readonly kind: "union"; readonly members: readonly Schema[] }
  | { readonly kind: "custom"; readonly parser: (value: unknown) => unknown };

/**
 * A schema whose parsed output has type `T`.
 * `_output` exists only at the type level and is always `undefined` at runtime.
 */
export type Schema<T = unknown> = SchemaDef & {
  readonly opts: FieldOptions<unknown>;
  readonly _output: T;
};

/** The TypeScript type produced by parsing with schema `S`. */
export type Infer<S> = S extends { readonly _output: infer T } ? T : never;

/** Applies `nullable`, `optional` and `default` options to a base type. */
export type ApplyOptions<T, O> =
  | T
  | (O extends { nullable: true } ? null : never)
  | (O extends { default: unknown } ? never : O extends { optional: true } ? undefined : never);

/** How the guard reacts to drift. */
export type Mode = "safe" | "strict" | "report-only";

/** Context passed to `onDrift`. */
export interface DriftContext {
  schemaName: string;
  url?: string;
}

/** Optional per-call context for parse functions. */
export interface ParseContext {
  /** Overrides the schema name used for reporting. */
  schemaName?: string;
  /** URL the input came from, forwarded to `onDrift`. */
  url?: string;
}

/** Result of a non-throwing parse. */
export interface ParseResult<T> {
  /** False only when a required field was missing or invalid with no default. */
  ok: boolean;
  data: T;
  issues: Issue[];
}

/** Key style used by `serialize`. */
export type KeyStyle = "camel" | "snake" | "kebab" | "as-declared" | "as-received";

/** Options for `serialize`. */
export interface SerializeOptions {
  /** Defaults to `"as-declared"`. */
  keyStyle?: KeyStyle;
}
