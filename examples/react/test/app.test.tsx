import { act, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { App } from "../src/App";
import { createAppGuard } from "../src/drift";
import { profileBody } from "../src/mocks/handlers";

/** Clicks "Fetch again" and waits for the response to be on screen. */
async function fetchAgain() {
  await act(async () => screen.getByRole("button", { name: "Fetch again" }).click());
  await waitFor(() => expect(screen.getByTestId("status").textContent).toBe("success"));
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

describe.each(["/", "/query"])("profile screen at #%s", (route) => {
  it("never crashes while the backend drifts, and the drift panel lists the issues", async () => {
    window.location.hash = route;
    render(<App guard={createAppGuard("safe")} pollMs={0} />);
    await waitFor(() => expect(screen.getByTestId("email").textContent).toBe("ada@example.com"));

    for (let i = 1; i < 6; i++) {
      await fetchAgain();
      await waitFor(() => expect(screen.getByTestId("email").textContent).toBe("ada@example.com"));
    }
    expect(screen.queryByRole("alert")).toBeNull();

    const log = within(screen.getByTestId("drift-log"))
      .getAllByRole("listitem")
      .map((li) => li.textContent);
    expect(log.some((t) => t.includes("emailAddress") && t.includes('"email_address"'))).toBe(true);
    expect(log.some((t) => t.includes("age") && t.includes("coerced"))).toBe(true);
    expect(log.some((t) => t.includes("role") && t.includes("invalid"))).toBe(true);
  });
});

describe("strict mode", () => {
  it("the DriftBoundary fallback replaces the screen instead of crashing the app", async () => {
    // React logs errors caught by boundaries; this one is expected.
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    render(<App guard={createAppGuard("strict")} pollMs={0} />);
    // The first response is clean.
    await waitFor(() => expect(screen.getByTestId("email").textContent).toBe("ada@example.com"));
    // The second uses email_address, which strict mode treats as drift.
    await act(async () => screen.getByRole("button", { name: "Fetch again" }).click());
    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toContain("The API response drifted"),
    );
    expect(screen.getByRole("navigation")).toBeTruthy();
    consoleError.mockRestore();
  });
});
