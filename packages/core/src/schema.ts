import type { ApplyOptions, FieldOptions, Infer, Primitive, Schema, SchemaDef } from "./types";

type NoOptions = Record<never, never>;
type Shape = Record<string, Schema>;
type Prettify<T> = { [K in keyof T]: T[K] } & {};
type EnumValues = readonly [string | number, ...(string | number)[]];

/** Parsed type of an object shape. */
export type InferShape<S extends Shape> = Prettify<{ [K in keyof S]: Infer<S[K]> }>;

/** Options for `d.enum`: `fallback` is used for unknown values. */
export type EnumOptions<V> = FieldOptions<V> & { fallback?: V };

/** Options for `d.object`. `name` is used in reports and runtime alias keys (`Name.field`). */
export type ObjectOptions<T> = FieldOptions<T> & { name?: string; reportUnknownKeys?: boolean };

function make<T>(def: SchemaDef, opts: object | undefined): Schema<T> {
  return { ...def, opts: (opts ?? {}) as FieldOptions<unknown> } as Schema<T>;
}

/** Schema builders. Every builder accepts the shared field options. */
export const d = {
  /** A string. Numbers and booleans are coerced with `String()`. */
  // `opts?: O & X` (not just `O`) gives callbacks like `transform: (v) => ...` a typed parameter
  // while O still captures literal flags such as `optional: true` for inference.
  string: <O extends FieldOptions<string> = NoOptions>(opts?: O & FieldOptions<string>) =>
    make<ApplyOptions<string, O>>({ kind: "string" }, opts),

  /** A finite number. Numeric strings are coerced. */
  number: <O extends FieldOptions<number> = NoOptions>(opts?: O & FieldOptions<number>) =>
    make<ApplyOptions<number, O>>({ kind: "number" }, opts),

  /** An integer. Same coercion as `number`, then must be whole. */
  int: <O extends FieldOptions<number> = NoOptions>(opts?: O & FieldOptions<number>) =>
    make<ApplyOptions<number, O>>({ kind: "int" }, opts),

  /** A boolean. Accepts "true"/"false", "yes"/"no", 1/0 and "1"/"0" when coercing. */
  boolean: <O extends FieldOptions<boolean> = NoOptions>(opts?: O & FieldOptions<boolean>) =>
    make<ApplyOptions<boolean, O>>({ kind: "boolean" }, opts),

  /** A `Date`, parsed from ISO-8601 or (when coercing) epoch seconds or milliseconds. */
  date: <O extends FieldOptions<Date> = NoOptions>(opts?: O & FieldOptions<Date>) =>
    make<ApplyOptions<Date, O>>({ kind: "date" }, opts),

  /** One of the declared values, matched case-insensitively when coercing. */
  enum: <const V extends EnumValues, O extends EnumOptions<V[number]> = NoOptions>(
    values: V,
    opts?: O & EnumOptions<V[number]>,
  ) => make<ApplyOptions<V[number], O>>({ kind: "enum", values, fallback: opts?.fallback }, opts),

  /** Exactly one primitive value. */
  literal: <const L extends Primitive, O extends FieldOptions<L> = NoOptions>(
    value: L,
    opts?: O & FieldOptions<L>,
  ) => make<ApplyOptions<L, O>>({ kind: "literal", value }, opts),

  /** An object with a fixed set of fields, each resolved with alias and key normalisation. */
  object: <S extends Shape, O extends ObjectOptions<InferShape<S>> = NoOptions>(
    shape: S,
    opts?: O & ObjectOptions<InferShape<S>>,
  ) =>
    make<ApplyOptions<InferShape<S>, O>>(
      { kind: "object", shape, name: opts?.name, reportUnknownKeys: opts?.reportUnknownKeys },
      opts,
    ),

  /** An array of `item`. A single non-array value is wrapped when coercing. */
  array: <S extends Schema, O extends FieldOptions<Infer<S>[]> = NoOptions>(
    item: S,
    opts?: O & FieldOptions<Infer<S>[]>,
  ) => make<ApplyOptions<Infer<S>[], O>>({ kind: "array", item }, opts),

  /** An object with arbitrary string keys whose values all match `value`. */
  record: <S extends Schema, O extends FieldOptions<Record<string, Infer<S>>> = NoOptions>(
    value: S,
    opts?: O & FieldOptions<Record<string, Infer<S>>>,
  ) => make<ApplyOptions<Record<string, Infer<S>>, O>>({ kind: "record", item: value }, opts),

  /** The first member that accepts the value without coercion, else the first that accepts it with coercion. */
  union: <
    const M extends readonly [Schema, ...Schema[]],
    O extends FieldOptions<Infer<M[number]>> = NoOptions,
  >(
    members: M,
    opts?: O & FieldOptions<Infer<M[number]>>,
  ) => make<ApplyOptions<Infer<M[number]>, O>>({ kind: "union", members }, opts),

  /** Any value except a missing one (null is accepted). */
  any: <O extends FieldOptions<unknown> = NoOptions>(opts?: O & FieldOptions<unknown>) =>
    make<unknown>({ kind: "any" }, opts),

  /** A value converted by your own parser. Throwing from `parser` marks the value invalid. */
  custom: <T, O extends FieldOptions<T> = NoOptions>(
    parser: (value: unknown) => T,
    opts?: O & FieldOptions<T>,
  ) => make<ApplyOptions<T, O>>({ kind: "custom", parser }, opts),
};
