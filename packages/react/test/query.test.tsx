import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { Guard } from "driftshield";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { d, DriftError, DriftShieldProvider } from "../src";
import { guardSelect, useSafeQuery } from "../src/query";
import { guardWith } from "./helpers";

const User = d.object(
  {
    id: d.int(),
    emailAddress: d.string(),
    role: d.enum(["admin", "viewer"], { fallback: "viewer" }),
  },
  { name: "User" },
);

function setup(guard: Guard) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children?: ReactNode }) => (
    <QueryClientProvider client={client}>
      <DriftShieldProvider guard={guard}>{children}</DriftShieldProvider>
    </QueryClientProvider>
  );
  return { client, wrapper };
}

const drifted = { id: "9", email_address: "a@b.c", role: "owner" };

describe("guardSelect", () => {
  it("parses the query data through the guard", async () => {
    const guard = guardWith();
    const { wrapper } = setup(guard);
    const select = guardSelect(guard, User);
    const { result } = renderHook(
      () => useQuery({ queryKey: ["user"], queryFn: async () => drifted as unknown, select }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual({ id: 9, emailAddress: "a@b.c", role: "viewer" });
    expect(guard.getIssuesSummary().total).toBeGreaterThan(0);
  });

  it("turns strict-mode drift into the query error", async () => {
    const guard = guardWith({ mode: "strict" });
    const { wrapper } = setup(guard);
    const { result } = renderHook(
      () =>
        useQuery({
          queryKey: ["user"],
          queryFn: async () => drifted as unknown,
          select: guardSelect(guard, User),
        }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error).toBeInstanceOf(DriftError);
  });
});

describe("useSafeQuery", () => {
  it("returns the query result with parsed data and issues", async () => {
    const guard = guardWith();
    const { wrapper } = setup(guard);
    const queryFn = vi.fn(async () => drifted);
    const { result } = renderHook(() => useSafeQuery(User, { queryKey: ["user", 9], queryFn }), {
      wrapper,
    });
    expect(result.current.isPending).toBe(true);
    expect(result.current.data).toBeUndefined();
    expect(result.current.issues).toEqual([]);

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual({ id: 9, emailAddress: "a@b.c", role: "viewer" });
    expect(result.current.issues.map((i) => `${i.kind}:${i.path}`).sort()).toEqual([
      "coerced:id",
      "invalid:role",
      "normalized:emailAddress",
    ]);
    expect(result.current.status).toBe("success");
    expect(typeof result.current.refetch).toBe("function");
    expect({ ...result.current }).toMatchObject({ status: "success", data: { id: 9 } });
  });

  it("parses once per response, not per render", async () => {
    const guard = guardWith();
    const spy = vi.spyOn(guard, "safeParse");
    const { wrapper } = setup(guard);
    const { result, rerender } = renderHook(
      () => useSafeQuery(User, { queryKey: ["user"], queryFn: async () => drifted }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    rerender();
    rerender();
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("surfaces query errors untouched", async () => {
    const { wrapper } = setup(guardWith());
    const { result } = renderHook(
      () =>
        useSafeQuery(User, {
          queryKey: ["user"],
          queryFn: async (): Promise<unknown> => {
            throw new Error("offline");
          },
        }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error?.message).toBe("offline");
    expect(result.current.data).toBeUndefined();
  });

  it("throws DriftError during render in strict mode", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { wrapper } = setup(guardWith({ mode: "strict" }));
    const seen: unknown[] = [];
    renderHook(
      () => {
        try {
          return useSafeQuery(User, { queryKey: ["user"], queryFn: async () => drifted });
        } catch (e) {
          seen.push(e);
          return null;
        }
      },
      { wrapper },
    );
    await waitFor(() => expect(seen[0]).toBeInstanceOf(DriftError));
    vi.restoreAllMocks();
  });
});
