// @ts-check
import { createGuard, d, safeFetch } from "driftshield";

/** The three real-world spellings the backend cycles through. */
export const KEY_VARIANTS = ["emailAddress", "email_address", "emailaddress"];

export const USER_URL = "/api/user";

/** What the frontend expects. DriftShield maps every variant onto `emailAddress`. */
export const User = d.object(
  {
    id: d.int(),
    name: d.string(),
    emailAddress: d.string(),
  },
  { name: "User" },
);

/**
 * A mock backend standing in for `fetch`. Every `intervalMs` the email key drifts to the next
 * spelling in KEY_VARIANTS, like a backend that renamed a field twice.
 * @param {{ intervalMs?: number, now?: () => number }} [options]
 */
export function createMockApi({ intervalMs = 3000, now = () => Date.now() } = {}) {
  const start = now();
  const variant = () =>
    KEY_VARIANTS[Math.floor((now() - start) / intervalMs) % KEY_VARIANTS.length];

  /** @param {string} _url */
  const fetchUser = async (_url) => {
    const body = { id: 42, name: "Ada Lovelace", [variant()]: "Ada@Example.com" };
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };
  return { fetch: fetchUser, variant };
}

/**
 * Routes requests for USER_URL to the mock API and everything else to the real fetch.
 * @param {{ fetch: (url: string) => Promise<Response> }} api
 */
export function installMockApi(api) {
  const realFetch = globalThis.fetch.bind(globalThis);
  /** @type {typeof fetch} */
  const routed = (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    return url.endsWith(USER_URL) ? api.fetch(url) : realFetch(input, init);
  };
  globalThis.fetch = routed;
}

/**
 * The naive approach: trusts the payload shape. Throws a TypeError as soon as the key drifts.
 * @param {(url: string) => Promise<Response>} fetchImpl
 */
export async function loadUserNaive(fetchImpl) {
  const json = await (await fetchImpl(USER_URL)).json();
  return { name: json.name, email: json.emailAddress.toLowerCase() };
}

/**
 * The DriftShield approach. Never throws; drift is reported through `onDrift`.
 * @param {(issue: import("driftshield").Issue, context: import("driftshield").DriftContext) => void} [onDrift]
 */
export function createGuardedLoader(onDrift) {
  const guard = createGuard({ mode: "safe", onDrift });
  return {
    guard,
    async load() {
      const result = await safeFetch(guard, User, USER_URL);
      return { ...result, email: result.data.emailAddress.toLowerCase() };
    },
  };
}
