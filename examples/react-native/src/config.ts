import { ALIASES_URL, mockFetch } from "./mockServer";

// Inlined by Expo at bundle time.
declare const process: { env: Record<string, string | undefined> };

/**
 * Set EXPO_PUBLIC_ALIASES_URL to a JSON file you can edit (a gist's raw URL, a bucket object)
 * to fetch real remote aliases instead of the mock: edit the file, bring the app back to the
 * foreground or tap "Refresh aliases", and the fix applies without a rebuild.
 */
const realAliasesUrl = process.env.EXPO_PUBLIC_ALIASES_URL;

export const aliasesUrl = realAliasesUrl || ALIASES_URL;
export const aliasesFetch = realAliasesUrl ? undefined : mockFetch;
export const usingRealAliases = Boolean(realAliasesUrl);
