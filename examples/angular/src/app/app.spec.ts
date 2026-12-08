import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { DriftShieldService, type Mode } from "driftshield-angular";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "./app";
import { appConfig } from "./app.config";
import { MOCK_LATENCY, profileBody, resetMockBackend } from "./mock-backend";

afterEach(() => TestBed.resetTestingModule());

async function render(mode: Mode): Promise<ComponentFixture<App>> {
  resetMockBackend();
  TestBed.configureTestingModule({
    providers: [...appConfig(mode).providers, { provide: MOCK_LATENCY, useValue: 0 }],
  });
  const fixture = TestBed.createComponent(App);
  fixture.componentRef.setInput("pollMs", 0);
  fixture.componentRef.setInput("forcePanel", true);
  await fixture.whenStable();
  return fixture;
}

const text = (fixture: ComponentFixture<App>, selector: string) =>
  (fixture.nativeElement as HTMLElement).querySelector(selector)?.textContent?.trim();

async function fetchAgain(fixture: ComponentFixture<App>) {
  (fixture.nativeElement as HTMLElement)
    .querySelector<HTMLButtonElement>("section button")!
    .click();
  await fixture.whenStable();
}

describe("mock backend", () => {
  it("rotates the email key and occasionally drifts age and role", () => {
    const bodies = [0, 1, 2, 3].map(profileBody);
    expect(bodies.map((b) => Object.keys(b)[2])).toEqual([
      "emailAddress",
      "email_address",
      "emailaddress",
      "emailAddress",
    ]);
    expect(bodies[2]!.age).toBe("36");
    expect(bodies[3]!.role).toBe("superuser");
  });
});

describe("profile screen", () => {
  it("never breaks while the backend drifts, and the drift panel lists the issues", async () => {
    const fixture = await render("safe");
    expect(text(fixture, "[data-testid=status]")).toBe("success");
    expect(text(fixture, "[data-testid=email]")).toBe("ada@example.com");

    for (let i = 1; i < 6; i++) {
      await fetchAgain(fixture);
      expect(text(fixture, "[data-testid=status]")).toBe("success");
      expect(text(fixture, "[data-testid=email]")).toBe("ada@example.com");
    }
    expect(text(fixture, "[data-testid=role]")).toBe("ADMIN");
    expect((fixture.nativeElement as HTMLElement).querySelector("[role=alert]")).toBeNull();

    const log = [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll("[data-testid=drift-log] li"),
    ].map((li) => li.textContent ?? "");
    expect(log.some((t) => t.includes("emailAddress") && t.includes('"email_address"'))).toBe(true);
    expect(log.some((t) => t.includes("age") && t.includes("coerced"))).toBe(true);
    expect(log.some((t) => t.includes("role") && t.includes("invalid"))).toBe(true);
    expect(text(fixture, "nav")).toContain("mode: safe");

    const issues = TestBed.inject(DriftShieldService).issues();
    expect(issues.every((i) => i.url === "/api/profile" && i.schemaName === "User")).toBe(true);
  });

  it("in strict mode a drifting response shows the error instead", async () => {
    const fixture = await render("strict");
    expect(text(fixture, "[data-testid=email]")).toBe("ada@example.com");

    // The second response uses email_address, which strict mode treats as drift.
    await fetchAgain(fixture);
    expect(text(fixture, "[data-testid=status]")).toBe("error");
    expect(text(fixture, "[role=alert]")).toContain("The API response drifted");
    expect(text(fixture, "[role=alert]")).toContain("emailAddress");
    expect((fixture.nativeElement as HTMLElement).querySelector("[data-testid=email]")).toBeNull();
  });
});
