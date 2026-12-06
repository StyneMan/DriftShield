import { render, renderHook, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createGuard, d, DriftShieldProvider, useGuard, useParsed, useSafeFetch } from "../src";

const User = d.object({ id: d.int() }, { name: "User" });

afterEach(() => vi.restoreAllMocks());

describe("DriftShieldProvider and useGuard", () => {
  it("provides the guard passed in", () => {
    const guard = createGuard({ mode: "safe" });
    const { result } = renderHook(() => useGuard(), {
      wrapper: ({ children }) => (
        <DriftShieldProvider guard={guard}>{children}</DriftShieldProvider>
      ),
    });
    expect(result.current).toBe(guard);
  });

  it("creates the guard from config once and keeps it across re-renders", () => {
    const seen = new Set<unknown>();
    function Probe() {
      seen.add(useGuard());
      return null;
    }
    const { rerender } = render(
      <DriftShieldProvider config={{ mode: "report-only" }}>
        <Probe />
      </DriftShieldProvider>,
    );
    for (let i = 0; i < 3; i++) {
      rerender(
        <DriftShieldProvider config={{ mode: "report-only" }}>
          <Probe />
        </DriftShieldProvider>,
      );
    }
    expect(seen.size).toBe(1);
    expect([...seen][0]).toMatchObject({ mode: "report-only" });
  });

  it("calls the latest onDrift passed in config", () => {
    const first = vi.fn();
    const second = vi.fn();
    let guard: ReturnType<typeof useGuard> | undefined;
    function Probe() {
      guard = useGuard();
      return null;
    }
    const { rerender } = render(
      <DriftShieldProvider config={{ mode: "safe", onDrift: first }}>
        <Probe />
      </DriftShieldProvider>,
    );
    rerender(
      <DriftShieldProvider config={{ mode: "safe", onDrift: second }}>
        <Probe />
      </DriftShieldProvider>,
    );
    guard!.safeParse(User, { id: "7" });
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledWith(expect.objectContaining({ kind: "coerced", path: "id" }), {
      schemaName: "User",
    });
  });

  it("creates a default guard when given no props", () => {
    const { result } = renderHook(() => useGuard(), {
      wrapper: ({ children }) => <DriftShieldProvider>{children}</DriftShieldProvider>,
    });
    expect(typeof result.current.safeParse).toBe("function");
  });

  it.each<[string, () => unknown]>([
    ["useGuard", () => useGuard()],
    ["useParsed", () => useParsed(User, {})],
    ["useSafeFetch", () => useSafeFetch(User, null)],
  ])("%s throws a clear error outside the provider", (_name, hook) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => renderHook(hook)).toThrow(/outside <DriftShieldProvider>/);
  });

  it("renders children", () => {
    render(
      <DriftShieldProvider config={{}}>
        <p>hello</p>
      </DriftShieldProvider>,
    );
    expect(screen.getByText("hello")).toBeTruthy();
  });
});
