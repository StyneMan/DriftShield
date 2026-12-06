import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { DriftShieldPlugin } from "driftshield-vue";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "../src/App.vue";
import { createAppGuard } from "../src/drift";
import { profileBody } from "../src/mocks/handlers";

let wrapper: VueWrapper | undefined;
afterEach(() => wrapper?.unmount());

function mountApp(mode: "safe" | "strict") {
  wrapper = mount(App, {
    props: { pollMs: 0 },
    global: { plugins: [[DriftShieldPlugin, { guard: createAppGuard(mode) }]] },
  });
  return wrapper;
}

/** Waits until MSW has answered and Vue has re-rendered. */
async function settle(w: VueWrapper) {
  for (let i = 0; i < 20 && w.find("[data-testid=status]").text() !== "success"; i++) {
    await new Promise((r) => setTimeout(r, 5));
    await flushPromises();
  }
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
  it("never crashes while the backend drifts, and the drift panel lists the issues", async () => {
    const w = mountApp("safe");
    await settle(w);
    expect(w.get("[data-testid=email]").text()).toBe("ada@example.com");

    for (let i = 1; i < 6; i++) {
      await w.get("button").trigger("click");
      await settle(w);
      expect(w.get("[data-testid=email]").text()).toBe("ada@example.com");
    }
    expect(w.find("[role=alert]").exists()).toBe(false);

    const log = w.findAll("[data-testid=drift-log] li").map((li) => li.text());
    expect(log.some((t) => t.includes("emailAddress") && t.includes('"email_address"'))).toBe(true);
    expect(log.some((t) => t.includes("age") && t.includes("coerced"))).toBe(true);
    expect(log.some((t) => t.includes("role") && t.includes("invalid"))).toBe(true);
    expect(w.get("nav").text()).toContain("mode: safe");
  });

  it("in strict mode the DriftBoundary fallback replaces the screen", async () => {
    // Vue reports errors routed through onErrorCaptured; this one is expected.
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const w = mountApp("strict");
    await settle(w);
    expect(w.get("[data-testid=email]").text()).toBe("ada@example.com");

    // The second response uses email_address, which strict mode treats as drift.
    await w.get("section button").trigger("click");
    for (let i = 0; i < 20 && !w.find("[role=alert]").exists(); i++) {
      await new Promise((r) => setTimeout(r, 5));
      await flushPromises();
    }
    expect(w.get("[role=alert]").text()).toContain("The API response drifted");
    expect(w.find("nav").exists()).toBe(true);
    vi.restoreAllMocks();
  });
});
