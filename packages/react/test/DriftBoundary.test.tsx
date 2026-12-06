import { act, render, screen } from "@testing-library/react";
import { Component, useState, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { d, DriftBoundary, DriftError, DriftShieldProvider, useParsed, useSafeFetch } from "../src";
import { controlledFetch, guardWith } from "./helpers";

const User = d.object({ id: d.int(), role: d.enum(["admin", "viewer"]) }, { name: "User" });

function UserCard({ raw }: { raw: unknown }) {
  const { data } = useParsed(User, raw);
  return <p>user {data.id}</p>;
}

class Outer extends Component<{ children: ReactNode }, { error: Error | null }> {
  override state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  override render() {
    return this.state.error ? <p>outer caught: {this.state.error.message}</p> : this.props.children;
  }
}

beforeEach(() => {
  // React logs every caught render error; keep the test output readable.
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("DriftBoundary", () => {
  it("catches DriftError thrown in strict mode and shows the fallback with issues", () => {
    const onError = vi.fn();
    render(
      <DriftShieldProvider guard={guardWith({ mode: "strict" })}>
        <DriftBoundary fallback={<p>Profile unavailable</p>} onError={onError}>
          <UserCard raw={{ id: "x", role: "owner" }} />
        </DriftBoundary>
      </DriftShieldProvider>,
    );
    expect(screen.getByText("Profile unavailable")).toBeTruthy();
    const list = document.querySelector("[data-driftshield-issues]");
    expect(list?.textContent).toContain("2 issues in User");
    expect(list?.textContent).toContain("id invalid");
    expect(list?.textContent).toContain("role invalid");
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0]![0]).toBeInstanceOf(DriftError);
  });

  it("renders children when nothing drifts", () => {
    render(
      <DriftShieldProvider guard={guardWith({ mode: "strict" })}>
        <DriftBoundary fallback={<p>fallback</p>}>
          <UserCard raw={{ id: 1, role: "admin" }} />
        </DriftBoundary>
      </DriftShieldProvider>,
    );
    expect(screen.getByText("user 1")).toBeTruthy();
  });

  it("lets non-drift errors propagate to the parent boundary", () => {
    const onError = vi.fn();
    function Broken(): ReactNode {
      throw new Error("boom");
    }
    render(
      <Outer>
        <DriftBoundary fallback={<p>drift fallback</p>} onError={onError}>
          <Broken />
        </DriftBoundary>
      </Outer>,
    );
    expect(screen.getByText("outer caught: boom")).toBeTruthy();
    expect(screen.queryByText("drift fallback")).toBeNull();
    expect(onError).not.toHaveBeenCalled();
  });

  it("passes error, issues and reset to a function fallback", () => {
    function App() {
      const [raw, setRaw] = useState<unknown>({ id: "x", role: "admin" });
      return (
        <DriftShieldProvider guard={guardWith({ mode: "strict" })}>
          <DriftBoundary
            showIssues={false}
            fallback={({ error, issues, reset }) => (
              <button
                onClick={() => {
                  setRaw({ id: 2, role: "admin" });
                  reset();
                }}
              >
                {error.schemaName}: {issues.length} issue - retry
              </button>
            )}
          >
            <UserCard raw={raw} />
          </DriftBoundary>
        </DriftShieldProvider>
      );
    }
    render(<App />);
    expect(document.querySelector("[data-driftshield-issues]")).toBeNull();
    act(() => screen.getByRole("button", { name: "User: 1 issue - retry" }).click());
    expect(screen.getByText("user 2")).toBeTruthy();
  });

  it("clears the error when resetKeys change", () => {
    const view = (raw: unknown) => (
      <DriftShieldProvider guard={guardWith({ mode: "strict" })}>
        <DriftBoundary fallback={<p>fallback</p>} resetKeys={[raw]}>
          <UserCard raw={raw} />
        </DriftBoundary>
      </DriftShieldProvider>
    );
    const { rerender } = render(view({ id: "bad", role: "admin" }));
    expect(screen.getByText("fallback")).toBeTruthy();
    rerender(view({ id: 3, role: "viewer" }));
    expect(screen.getByText("user 3")).toBeTruthy();
  });

  it("catches drift from useSafeFetch in strict mode", async () => {
    const { fn, calls } = controlledFetch();
    function Remote() {
      const { data } = useSafeFetch(User, "/u", undefined, { fetch: fn });
      return <p>{data ? `user ${data.id}` : "loading"}</p>;
    }
    render(
      <DriftShieldProvider guard={guardWith({ mode: "strict" })}>
        <DriftBoundary fallback={<p>drifted</p>}>
          <Remote />
        </DriftBoundary>
      </DriftShieldProvider>,
    );
    await act(async () => calls[0]!.respond({ id: 1, role: "owner" }));
    expect(screen.getByText("drifted")).toBeTruthy();
  });

  it("does not throw in safe mode: the screen keeps rendering", () => {
    render(
      <DriftShieldProvider guard={guardWith({ mode: "safe" })}>
        <DriftBoundary fallback={<p>fallback</p>}>
          <UserCard raw={{ id: "5", role: "owner" }} />
        </DriftBoundary>
      </DriftShieldProvider>,
    );
    expect(screen.getByText("user 5")).toBeTruthy();
  });
});
