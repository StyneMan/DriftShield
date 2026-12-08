import { Component, inject, type Signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { afterEach, describe, expect, it } from "vitest";
import {
  createGuard,
  DRIFT_SHIELD,
  DriftShieldModule,
  DriftShieldService,
  provideDriftShield,
} from "../src";
import { User } from "./fixtures";

afterEach(() => TestBed.resetTestingModule());

describe("provideDriftShield", () => {
  it("creates a guard from a config and registers it under DRIFT_SHIELD", () => {
    TestBed.configureTestingModule({ providers: [provideDriftShield({ mode: "report-only" })] });
    const guard = TestBed.inject(DRIFT_SHIELD);
    expect(guard.mode).toBe("report-only");
    expect(guard.safeParse(User, { id: "1" }).data.id).toBe(1);
    // One guard per injector.
    expect(TestBed.inject(DRIFT_SHIELD)).toBe(guard);
  });

  it("uses a guard passed in as is, and binds the service to it", () => {
    const guard = createGuard({ mode: "safe" });
    TestBed.configureTestingModule({ providers: [provideDriftShield({ guard })] });
    expect(TestBed.inject(DRIFT_SHIELD)).toBe(guard);
    const service = TestBed.inject(DriftShieldService);
    expect(service.guard).toBe(guard);
    expect(service.mode).toBe("safe");
  });

  it("forwards GuardConfig options such as onDrift", () => {
    const seen: string[] = [];
    TestBed.configureTestingModule({
      providers: [provideDriftShield({ mode: "safe", onDrift: (issue) => seen.push(issue.path) })],
    });
    TestBed.inject(DriftShieldService).safeParse(User, { id: 1, name: "A" });
    expect(seen).toContain("emailAddress");
  });

  it("makes the service available to standalone components", () => {
    @Component({ selector: "ds-probe", template: "{{ count() }}" })
    class Probe {
      private readonly drift = inject(DriftShieldService);
      readonly issues: Signal<readonly unknown[]> = this.drift.issues;
      count = () => this.issues().length;
    }
    TestBed.configureTestingModule({
      imports: [Probe],
      providers: [provideDriftShield({ mode: "safe" })],
    });
    const fixture = TestBed.createComponent(Probe);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toBe("0");
  });

  it("DriftShieldModule.forRoot provides the same things for NgModule apps", () => {
    TestBed.configureTestingModule({ imports: [DriftShieldModule.forRoot({ mode: "strict" })] });
    expect(TestBed.inject(DRIFT_SHIELD).mode).toBe("strict");
    expect(TestBed.inject(DriftShieldService).mode).toBe("strict");
  });
});

describe("without provideDriftShield", () => {
  it("injecting DriftShieldService throws an error that says what to add", () => {
    TestBed.configureTestingModule({});
    expect(() => TestBed.inject(DriftShieldService)).toThrow(
      /no guard provided\. Add provideDriftShield\(\)/,
    );
  });

  it("DRIFT_SHIELD has no provider", () => {
    TestBed.configureTestingModule({});
    expect(() => TestBed.inject(DRIFT_SHIELD)).toThrow(/No provider/);
  });
});
