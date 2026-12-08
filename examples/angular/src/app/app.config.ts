import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { provideZonelessChangeDetection, type ApplicationConfig } from "@angular/core";
import { driftShieldInterceptor, provideDriftShield, type Mode } from "driftshield-angular";
import { mockBackendInterceptor } from "./mock-backend";

/** Add `?strict` to the URL to see strict mode turn drift into an error. */
export function modeFromLocation(search = globalThis.location?.search ?? ""): Mode {
  return new URLSearchParams(search).has("strict") ? "strict" : "safe";
}

export function appConfig(mode: Mode = modeFromLocation()): ApplicationConfig {
  return {
    providers: [
      provideZonelessChangeDetection(),
      provideDriftShield({ mode, maxIssues: 30 }),
      // DriftShield first, so it parses what the mock backend answers.
      provideHttpClient(withInterceptors([driftShieldInterceptor, mockBackendInterceptor])),
    ],
  };
}
