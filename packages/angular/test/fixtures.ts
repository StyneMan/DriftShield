import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { d, driftShieldInterceptor, provideDriftShield, type DriftShieldOptions } from "../src";

export const User = d.object(
  {
    id: d.int(),
    name: d.string(),
    emailAddress: d.string(),
    role: d.enum(["admin", "editor", "viewer"], { fallback: "viewer" }),
  },
  { name: "User" },
);

/** The spellings of the same field a drifting backend sends. */
export const EMAIL_KEYS = ["emailAddress", "email_address", "emailaddress"] as const;

export function userBody(emailKey: string = "emailAddress"): Record<string, unknown> {
  return { id: 7, name: "Ada", [emailKey]: "ada@example.com", role: "admin" };
}

/** TestBed with the guard, HttpClient with the interceptor, and the testing backend. */
export function setupHttp(options: DriftShieldOptions = { mode: "safe" }): HttpTestingController {
  TestBed.configureTestingModule({
    providers: [
      provideDriftShield(options),
      provideHttpClient(withInterceptors([driftShieldInterceptor])),
      provideHttpClientTesting(),
    ],
  });
  return TestBed.inject(HttpTestingController);
}
