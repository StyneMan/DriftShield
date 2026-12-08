import { HttpResponse, type HttpInterceptorFn } from "@angular/common/http";
import { inject, InjectionToken } from "@angular/core";
import { delay, of } from "rxjs";

/** The endpoint the profile screen reads. Answered in memory by `mockBackendInterceptor`. */
export const PROFILE_URL = "/api/profile";

/** The spellings the "backend" rotates through for the same field. */
export const EMAIL_KEYS = ["emailAddress", "email_address", "emailaddress"] as const;

/** Simulated network latency in ms. Tests set 0, which answers synchronously. */
export const MOCK_LATENCY = new InjectionToken<number>("MOCK_LATENCY", {
  providedIn: "root",
  factory: () => 150,
});

let requests = 0;

/** Restarts the rotation (used by tests). */
export function resetMockBackend(): void {
  requests = 0;
}

/**
 * Builds the n-th response. Deterministic so the drift is easy to follow and to test:
 * - the email key rotates on every request,
 * - every 3rd response sends `age` as a string,
 * - every 4th response sends a role the frontend has never heard of.
 */
export function profileBody(n: number): Record<string, unknown> {
  return {
    id: 42,
    name: "Ada Lovelace",
    [EMAIL_KEYS[n % EMAIL_KEYS.length]!]: "Ada@Example.com",
    age: n % 3 === 2 ? "36" : 36,
    role: n % 4 === 3 ? "superuser" : "admin",
  };
}

/**
 * An in-memory backend: answers `GET /api/profile`, passes everything else on. It must come
 * after `driftShieldInterceptor` in `withInterceptors([...])` so DriftShield sees its responses.
 */
export const mockBackendInterceptor: HttpInterceptorFn = (req, next) => {
  if (req.method !== "GET" || req.url !== PROFILE_URL) return next(req);
  const latency = inject(MOCK_LATENCY);
  const response = of(
    new HttpResponse({ status: 200, url: req.url, body: profileBody(requests++) }),
  );
  return latency > 0 ? response.pipe(delay(latency)) : response;
};
