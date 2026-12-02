import { createLookup } from "./keys";
import type { Issue, IssueKind, Schema } from "./types";
import { cloneValue, errorMessage, isObject, join, setKey, typeOf } from "./util";

/** Mutable state for one parse call. */
export interface ParseState {
  issues: Issue[];
  /** Set when a required value was missing or invalid with no default. */
  fatal: boolean;
  reportOnly: boolean;
  /** Guard-level coercion default. */
  coerce: boolean;
  /** Forces coercion off (first union pass). */
  noCoerce: boolean;
  reportUnknownKeys: boolean;
  aliases: ReadonlyMap<string, readonly string[]>;
  /** Last raw key seen per declared field, used by `as-received` serialisation. */
  seenKeys: WeakMap<Schema, Map<string, string>>;
  /** Objects currently being parsed, to detect cycles. */
  stack: Set<object>;
  /** Extra detail for the next invalid issue. */
  why: string;
}

type ObjectSchema = Extract<Schema, { kind: "object" }>;

const FAIL: unique symbol = Symbol("fail");
const NUMERIC = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;
const ISO_DATE =
  /^(\d{4})-(\d\d)-(\d\d)(?:[t ](\d\d):(\d\d)(?::(\d\d)(?:\.(\d{1,9}))?)?(z|[+-]\d\d(?::?\d\d)?)?)?$/i;
const VIA_KIND: Record<string, IssueKind> = {
  alias: "aliased",
  normalized: "normalized",
  runtime: "runtime_alias",
};

/** Human-readable type of a schema, used in issue `expected`. */
export function describe(s: Schema): string {
  switch (s.kind) {
    case "enum":
      return `enum(${s.values.join("|")})`;
    case "literal":
      return `literal(${JSON.stringify(s.value)})`;
    case "array":
    case "record":
      return `${s.kind}<${describe(s.item)}>`;
    case "union":
      return s.members.map(describe).join(" | ");
    case "object":
      return s.name ?? "object";
    default:
      return s.kind;
  }
}

/**
 * The value used when a field is unusable: its default, `undefined` if optional, `null` if
 * nullable, otherwise a typed empty value. Objects are filled field by field so nested
 * reads never hit `undefined`.
 */
export function emptyOf(s: Schema): unknown {
  const o = s.opts;
  if (o.default !== undefined) return cloneValue(o.default);
  if (o.optional) return undefined;
  if (o.nullable) return null;
  switch (s.kind) {
    case "string":
      return "";
    case "number":
    case "int":
      return 0;
    case "boolean":
      return false;
    case "date":
      return new Date(0);
    case "enum":
      return s.fallback ?? s.values[0];
    case "literal":
      return s.value;
    case "array":
      return [];
    case "record":
      return {};
    case "object": {
      const out: Record<string, unknown> = {};
      for (const k of Object.keys(s.shape)) {
        const v = emptyOf(s.shape[k]);
        if (v !== undefined) setKey(out, k, v);
      }
      return out;
    }
    case "union":
      return emptyOf(s.members[0]);
    default:
      return null;
  }
}

/** Parses ISO-8601 (`YYYY-MM-DD[THH:mm[:ss[.fff]]][Z|±HH:mm]`) to epoch ms. No zone means UTC. */
export function parseIsoDate(text: string): number | undefined {
  const m = ISO_DATE.exec(text.trim());
  if (!m) return undefined;
  const [y, mo, da, h = 0, mi = 0, se = 0] = m.slice(1, 7).map((x) => (x ? Number(x) : 0));
  const ms = m[7] ? Number(m[7].slice(0, 3).padEnd(3, "0")) : 0;
  if (mo < 1 || mo > 12 || da < 1 || h > 23 || mi > 59 || se > 59) return undefined;
  const date = new Date(0);
  date.setUTCFullYear(y, mo - 1, da); // unlike Date.UTC, keeps years 0-99 literal
  date.setUTCHours(h, mi, se, ms);
  if (date.getUTCDate() !== da) return undefined;
  const t = date.getTime();
  const zone = m[8];
  if (!zone || zone.toLowerCase() === "z") return t;
  const digits = zone.replace(":", "");
  const offset = Number(digits.slice(1, 3)) * 60 + Number(digits.slice(3, 5) || 0);
  return t - (zone[0] === "-" ? -offset : offset) * 60_000;
}

function toNumber(v: unknown): number | undefined {
  return typeof v === "string" && NUMERIC.test(v.trim()) ? Number(v.trim()) : undefined;
}

function toBool(v: unknown): boolean | undefined {
  const k = typeof v === "string" ? v.trim().toLowerCase() : v;
  if (k === true || k === "true" || k === "yes" || k === "1" || k === 1) return true;
  if (k === false || k === "false" || k === "no" || k === "0" || k === 0) return false;
  return undefined;
}

function coerceOn(s: Schema, st: ParseState): boolean {
  return !st.noCoerce && (s.opts.coerce ?? st.coerce);
}

function at(path: string): string {
  return path || "<root>";
}

function invalid(s: Schema, v: unknown, path: string, st: ParseState): unknown {
  const expected = describe(s);
  const receivedType = typeOf(v);
  const why = st.why ? ` (${st.why})` : "";
  st.why = "";
  st.issues.push({
    path,
    kind: "invalid",
    expected,
    receivedType,
    message: `Invalid ${at(path)}: expected ${expected}, received ${receivedType}${why}`,
  });
  if (s.opts.default === undefined && !s.opts.optional) st.fatal = true;
  return st.reportOnly ? v : emptyOf(s);
}

/** Parses `v` (which may be `undefined` for a missing value) against `s`. Never throws. */
export function parseField(s: Schema, v: unknown, path: string, st: ParseState): unknown {
  const o = s.opts;
  if (v === undefined) {
    if (o.default !== undefined) {
      if (!o.optional) {
        st.issues.push({
          path,
          kind: "defaulted",
          expected: describe(s),
          message: `Missing ${at(path)}, used default`,
        });
      }
      return cloneValue(o.default);
    }
    if (o.optional) return undefined;
    st.fatal = true;
    st.issues.push({
      path,
      kind: "missing",
      expected: describe(s),
      message: `Missing required ${at(path)}`,
    });
    return emptyOf(s);
  }
  if (v === null && s.kind !== "any" && !(s.kind === "literal" && s.value === null)) {
    if (o.nullable) return null;
    if (s.kind === "array" && o.default === undefined && coerceOn(s, st)) {
      st.issues.push({
        path,
        kind: "coerced",
        expected: describe(s),
        receivedType: "null",
        message: `Coerced ${at(path)} from null to []`,
      });
      return [];
    }
    return invalid(s, v, path, st);
  }

  let out = convert(s, v, path, st);
  if (out === FAIL) return invalid(s, v, path, st);
  if (o.transform) {
    try {
      out = o.transform(out);
    } catch (e) {
      st.why = `transform threw: ${errorMessage(e)}`;
      return invalid(s, v, path, st);
    }
  }
  if (o.validate) {
    let passed = false;
    try {
      passed = Boolean(o.validate(out));
    } catch (e) {
      st.why = `validate threw: ${errorMessage(e)}`;
    }
    if (!passed) {
      st.why ||= "validate() returned false";
      return invalid(s, v, path, st);
    }
  }
  return out;
}

function enter<T>(obj: object, st: ParseState, fn: () => T): T | typeof FAIL {
  if (st.stack.has(obj)) {
    st.why = "cyclic reference";
    return FAIL;
  }
  st.stack.add(obj);
  try {
    return fn();
  } finally {
    st.stack.delete(obj);
  }
}

function convert(s: Schema, v: unknown, path: string, st: ParseState): unknown {
  const co = coerceOn(s, st);
  const coerced = <T>(out: T): T => {
    st.issues.push({
      path,
      kind: "coerced",
      expected: describe(s),
      receivedType: typeOf(v),
      message: `Coerced ${at(path)} from ${typeOf(v)} to ${describe(s)}`,
    });
    return out;
  };

  switch (s.kind) {
    case "string":
      if (typeof v === "string") return v;
      return co && (typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v)))
        ? coerced(String(v))
        : FAIL;

    case "number":
    case "int": {
      const n = typeof v === "number" ? v : co ? toNumber(v) : undefined;
      if (n === undefined || !Number.isFinite(n) || (s.kind === "int" && !Number.isInteger(n))) {
        return FAIL;
      }
      return typeof v === "number" ? n : coerced(n);
    }

    case "boolean": {
      if (typeof v === "boolean") return v;
      const b = co ? toBool(v) : undefined;
      return b === undefined ? FAIL : coerced(b);
    }

    case "date": {
      if (v instanceof Date) return Number.isNaN(v.getTime()) ? FAIL : new Date(v.getTime());
      if (typeof v === "string") {
        const t = parseIsoDate(v);
        return t === undefined ? FAIL : new Date(t);
      }
      if (co && typeof v === "number" && Number.isFinite(v)) {
        const date = new Date(v > 1e11 ? v : v * 1000);
        return Number.isNaN(date.getTime()) ? FAIL : coerced(date);
      }
      return FAIL;
    }

    case "enum": {
      if ((s.values as readonly unknown[]).includes(v)) return v;
      if (co && (typeof v === "string" || typeof v === "number")) {
        const wanted = String(v).trim().toLowerCase();
        const hit = s.values.find((x) => String(x).toLowerCase() === wanted);
        if (hit !== undefined) return coerced(hit);
      }
      if (s.fallback === undefined) return FAIL;
      st.issues.push({
        path,
        kind: "invalid",
        expected: describe(s),
        receivedType: typeOf(v),
        message: `Unknown value ${JSON.stringify(v)} at ${at(path)}, used fallback ${JSON.stringify(s.fallback)}`,
      });
      return st.reportOnly ? v : s.fallback;
    }

    case "literal": {
      const lit = s.value;
      if (v === lit || !co) return v === lit ? v : FAIL;
      const c =
        typeof lit === "number"
          ? toNumber(v)
          : typeof lit === "boolean"
            ? typeof v === "boolean"
              ? undefined
              : toBool(v)
            : typeof lit === "string" && (typeof v === "number" || typeof v === "boolean")
              ? String(v)
              : undefined;
      return c === lit ? coerced(c) : FAIL;
    }

    case "array": {
      if (!Array.isArray(v) && !co) return FAIL;
      const arr: unknown[] = Array.isArray(v) ? v : coerced([v]);
      return enter(arr, st, () => {
        const out: unknown[] = [];
        for (let i = 0; i < arr.length; i++) {
          out.push(parseField(s.item, arr[i], `${path}[${i}]`, st));
        }
        return out;
      });
    }

    case "record": {
      if (!isObject(v)) return FAIL;
      return enter(v, st, () => {
        const out: Record<string, unknown> = {};
        for (const k of Object.keys(v)) {
          const val = parseField(s.item, v[k], join(path, k), st);
          if (val !== undefined) setKey(out, k, val);
        }
        return out;
      });
    }

    case "object":
      return isObject(v) ? enter(v, st, () => parseObject(s, v, path, st)) : FAIL;

    case "union": {
      for (const strictPass of [true, false]) {
        if (!strictPass && !co) break;
        for (const member of s.members) {
          const sub: ParseState = {
            ...st,
            issues: [],
            fatal: false,
            reportOnly: false,
            noCoerce: strictPass || st.noCoerce,
            why: "",
          };
          const out = parseField(member, v, path, sub);
          if (!sub.fatal && !sub.issues.some((i) => i.kind === "invalid" || i.kind === "missing")) {
            st.issues.push(...sub.issues);
            return out;
          }
        }
      }
      return FAIL;
    }

    case "custom":
      try {
        return s.parser(v);
      } catch (e) {
        st.why = errorMessage(e);
        return FAIL;
      }

    default:
      return v;
  }
}

function parseObject(
  s: ObjectSchema,
  src: Record<string, unknown>,
  path: string,
  st: ParseState,
): Record<string, unknown> {
  const keys = Object.keys(src);
  const fields = Object.keys(s.shape);
  const reserved = new Set(fields);
  const used = new Set<string>();
  const lookup = createLookup(src, keys);
  let seen = st.seenKeys.get(s);
  if (!seen) st.seenKeys.set(s, (seen = new Map()));
  const out: Record<string, unknown> = {};

  for (const f of fields) {
    const fs = s.shape[f];
    const p = join(path, f);
    const runtime = s.name ? st.aliases.get(`${s.name}.${f}`) : undefined;
    const r = lookup(f, fs.opts.aliases, runtime, reserved);
    let raw: unknown;
    if (r) {
      used.add(r.key);
      seen.set(f, r.key);
      raw = src[r.key];
      if (r.via !== "exact") {
        st.issues.push({
          path: p,
          kind: VIA_KIND[r.via],
          receivedKey: r.key,
          message: `Read ${p} from key "${r.key}" (${r.via})`,
        });
      }
      if (r.candidates.length > 1) {
        st.issues.push({
          path: p,
          kind: "ambiguous",
          receivedKey: r.key,
          message: `Keys ${r.candidates.map((k) => `"${k}"`).join(", ")} all match ${p}; used "${r.key}"`,
        });
      }
    }
    const val = parseField(fs, raw, p, st);
    if (val !== undefined) setKey(out, f, val);
  }

  if (s.reportUnknownKeys ?? st.reportUnknownKeys) {
    for (const k of keys) {
      if (!used.has(k)) {
        st.issues.push({
          path: join(path, k),
          kind: "unknown_key",
          receivedKey: k,
          message: `Unknown key "${k}" at ${at(path)}`,
        });
      }
    }
  }
  return out;
}
