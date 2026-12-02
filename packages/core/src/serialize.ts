import { toKeyStyle } from "./keys";
import type { KeyStyle, Schema } from "./types";
import { isObject, setKey } from "./util";

function fits(s: Schema, v: unknown): boolean {
  switch (s.kind) {
    case "object":
    case "record":
      return isObject(v);
    case "array":
      return Array.isArray(v);
    case "date":
      return v instanceof Date;
    case "string":
      return typeof v === "string";
    case "number":
    case "int":
      return typeof v === "number";
    case "boolean":
      return typeof v === "boolean";
    case "enum":
      return (s.values as readonly unknown[]).includes(v);
    case "literal":
      return v === s.value;
    default:
      return true;
  }
}

/**
 * Converts a parsed value back to JSON-compatible wire data. Dates become ISO strings,
 * `undefined` fields are dropped, and object keys follow `style`.
 */
export function serializeValue(
  s: Schema,
  v: unknown,
  style: KeyStyle,
  seenKeys: WeakMap<Schema, Map<string, string>>,
): unknown {
  if (v === undefined || v === null) return v;
  switch (s.kind) {
    case "date":
      return v instanceof Date ? (Number.isNaN(v.getTime()) ? null : v.toISOString()) : v;
    case "array":
      return Array.isArray(v) ? v.map((x) => serializeValue(s.item, x, style, seenKeys)) : v;
    case "record": {
      if (!isObject(v)) return v;
      const out: Record<string, unknown> = {};
      for (const k of Object.keys(v)) {
        if (v[k] !== undefined) setKey(out, k, serializeValue(s.item, v[k], style, seenKeys));
      }
      return out;
    }
    case "object": {
      if (!isObject(v)) return v;
      const received = seenKeys.get(s);
      const out: Record<string, unknown> = {};
      for (const f of Object.keys(s.shape)) {
        if (v[f] === undefined) continue;
        const key =
          style === "as-declared"
            ? f
            : style === "as-received"
              ? (received?.get(f) ?? f)
              : toKeyStyle(f, style);
        setKey(out, key, serializeValue(s.shape[f], v[f], style, seenKeys));
      }
      return out;
    }
    case "union":
      return serializeValue(s.members.find((m) => fits(m, v)) ?? s.members[0], v, style, seenKeys);
    default:
      return v;
  }
}
