import { hasOwn } from "./util";

/**
 * Unicode NFKC when the engine supports it. `String.prototype.normalize` can be missing or throw
 * on JavaScript engines built without full Unicode data (some React Native / Hermes builds), and
 * then keys are compared without compatibility folding. Checked on every call so a polyfill
 * installed after this module loads is still used.
 */
function nfkc(key: string): string {
  try {
    return typeof key.normalize === "function" ? key.normalize("NFKC") : key;
  } catch {
    return key;
  }
}

/**
 * Canonical form of a key: Unicode NFKC (where supported), lower-case, with `_`, `-`, `.` and
 * whitespace removed. `emailAddress`, `email_address` and `email-address` all become `emailaddress`.
 */
export function normalizeKey(key: string): string {
  return nfkc(key)
    .toLowerCase()
    .replace(/[\s_.-]/g, "");
}

/** Which resolution step found the key. */
export type ResolveVia = "exact" | "alias" | "normalized" | "runtime";

/** Result of resolving a field name against an object's keys. */
export interface ResolvedKey {
  /** The raw key that was chosen. */
  key: string;
  via: ResolveVia;
  /** Every raw key that matched at the winning step, in object key order. More than one means ambiguity. */
  candidates: string[];
}

/** Looks up one field in a fixed object. */
export type KeyLookup = (
  field: string,
  aliases?: readonly string[],
  runtimeAliases?: readonly string[],
  reserved?: ReadonlySet<string>,
) => ResolvedKey | undefined;

/**
 * Creates a lookup for `obj`. The normalised-key index is built at most once, and only when
 * a field is not found by exact key or declared alias, so lookups stay O(n) per object.
 * Keys in `reserved` (exact names of other fields) are never taken by steps 2-4.
 */
export function createLookup(obj: object, keys: readonly string[]): KeyLookup {
  let index: Map<string, string[]> | undefined;

  return (field, aliases = [], runtimeAliases = [], reserved) => {
    if (hasOwn(obj, field)) return { key: field, via: "exact", candidates: [field] };
    const free = (k: string) => !reserved?.has(k);
    const found = (via: ResolveVia, candidates: string[]): ResolvedKey | undefined =>
      candidates.length > 0 ? { key: candidates[0], via, candidates } : undefined;
    const byList = (list: readonly string[]) =>
      list.length > 0 ? keys.filter((k) => list.includes(k) && free(k)) : [];

    const aliased = found("alias", byList(aliases));
    if (aliased) return aliased;

    if (!index) {
      index = new Map();
      for (const k of keys) {
        const n = normalizeKey(k);
        const list = index.get(n);
        if (list) list.push(k);
        else index.set(n, [k]);
      }
    }
    const targets = new Set([field, ...aliases].map(normalizeKey));
    const hits = new Set<string>();
    for (const t of targets) for (const k of index.get(t) ?? []) if (free(k)) hits.add(k);
    const normalized = found(
      "normalized",
      targets.size === 1 ? [...hits] : keys.filter((k) => hits.has(k)),
    );
    if (normalized) return normalized;

    return found("runtime", byList(runtimeAliases));
  };
}

/**
 * Finds which key of `obj` holds `fieldName`: exact key, then `aliases` (declared order of
 * priority is overridden by object key order when several match), then normalised match,
 * then `runtimeAliases`. Returns undefined when nothing matches.
 */
export function resolveKey(
  obj: object,
  fieldName: string,
  aliases?: readonly string[],
  runtimeAliases?: readonly string[],
): ResolvedKey | undefined {
  return createLookup(obj, Object.keys(obj))(fieldName, aliases, runtimeAliases);
}

/** Converts a declared key to camelCase, snake_case or kebab-case. */
export function toKeyStyle(key: string, style: "camel" | "snake" | "kebab"): string {
  const words = key
    .replace(/([a-z\d])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .split(/[\s_.-]+/)
    .filter(Boolean)
    .map((w) => w.toLowerCase());
  if (style === "snake") return words.join("_");
  if (style === "kebab") return words.join("-");
  return words.map((w, i) => (i === 0 ? w : w[0].toUpperCase() + w.slice(1))).join("");
}
