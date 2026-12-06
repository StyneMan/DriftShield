import { act, render, renderHook, screen } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { d, DriftShieldProvider, SafeFetchError, useSafeFetch } from "../src";
import { controlledFetch, guardWith, wrapperFor } from "./helpers";

const User = d.object(
  { id: d.int(), name: d.string(), emailAddress: d.string() },
  { name: "User" },
);

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

type FetchImpl = (input: string, init?: RequestInit) => Promise<Response>;

function Profile({ url = "/api/user", fetchImpl }: { url?: string | null; fetchImpl?: FetchImpl }) {
  const { status, data, error } = useSafeFetch(User, url, undefined, { fetch: fetchImpl });
  if (status === "idle") return <p>idle</p>;
  if (status === "error")
    return (
      <p role="alert">
        {error.kind}: {error.message}
      </p>
    );
  if (!data) return <p>loading</p>;
  return (
    <p>
      {status === "loading" ? "refreshing " : ""}
      {data.name} &lt;{data.emailAddress.toLowerCase()}&gt;
    </p>
  );
}

describe("useSafeFetch", () => {
  it("goes loading -> success and parses with the provider's guard", async () => {
    const { fn, calls } = controlledFetch();
    vi.stubGlobal("fetch", fn);
    const onDrift = vi.fn();
    const guard = guardWith({ onDrift });
    const { result } = renderHook(() => useSafeFetch(User, "/api/user"), {
      wrapper: wrapperFor(guard),
    });

    expect(result.current).toMatchObject({ status: "loading", data: undefined, error: null });
    await act(async () => calls[0]!.respond({ id: "7", name: "Ada", emailAddress: "A@B.C" }));

    expect(result.current).toMatchObject({
      status: "success",
      ok: true,
      error: null,
      data: { id: 7, name: "Ada", emailAddress: "A@B.C" },
    });
    expect(result.current.issues).toEqual([
      expect.objectContaining({ kind: "coerced", path: "id" }),
    ]);
    expect(onDrift).toHaveBeenCalledWith(expect.objectContaining({ kind: "coerced" }), {
      schemaName: "User",
      url: "/api/user",
    });
  });

  it.each(["emailAddress", "email_address", "emailaddress"])(
    "renders the email when the key is %s",
    async (key) => {
      const { fn, calls } = controlledFetch();
      render(
        <DriftShieldProvider guard={guardWith()}>
          <Profile fetchImpl={fn} />
        </DriftShieldProvider>,
      );
      expect(screen.getByText("loading")).toBeTruthy();
      await act(async () => calls[0]!.respond({ id: 1, name: "Ada", [key]: "Ada@Example.com" }));
      expect(screen.getByText("Ada <ada@example.com>")).toBeTruthy();
    },
  );

  it("url === null is idle and fetches nothing", () => {
    const { fn } = controlledFetch();
    const { result } = renderHook(() => useSafeFetch(User, null, undefined, { fetch: fn }), {
      wrapper: wrapperFor(guardWith()),
    });
    expect(result.current).toMatchObject({
      status: "idle",
      data: undefined,
      ok: false,
      error: null,
    });
    expect(fn).not.toHaveBeenCalled();
  });

  it("aborts on unmount and never updates state afterwards", async () => {
    const errors = vi.spyOn(console, "error");
    const { fn, calls } = controlledFetch();
    const renders = vi.fn();
    function Probe() {
      renders(useSafeFetch(User, "/api/user", undefined, { fetch: fn }).status);
      return null;
    }
    const { unmount } = render(
      <DriftShieldProvider guard={guardWith()}>
        <Probe />
      </DriftShieldProvider>,
    );
    expect(calls).toHaveLength(1);
    unmount();
    expect(calls[0]!.signal?.aborted).toBe(true);

    // A fetch that ignores the signal and resolves late must still be dropped.
    calls[0]!.respond({ id: 1, name: "late", emailAddress: "x" });
    await new Promise((r) => setTimeout(r, 10));
    expect(renders.mock.calls.map(([s]) => s)).toEqual(["loading"]);
    expect(errors).not.toHaveBeenCalled();
  });

  it("cancels the previous request when the url changes", async () => {
    const { fn, calls } = controlledFetch();
    const guard = guardWith();
    const view = render(
      <DriftShieldProvider guard={guard}>
        <Profile fetchImpl={fn} url="/api/users/1" />
      </DriftShieldProvider>,
    );
    view.rerender(
      <DriftShieldProvider guard={guard}>
        <Profile fetchImpl={fn} url="/api/users/2" />
      </DriftShieldProvider>,
    );
    expect(calls.map((c) => [c.url, c.signal?.aborted])).toEqual([
      ["/api/users/1", true],
      ["/api/users/2", false],
    ]);
    await act(async () => {
      calls[0]!.respond({ id: 1, name: "Stale", emailAddress: "stale@x" });
      calls[1]!.respond({ id: 2, name: "Fresh", emailAddress: "fresh@x" });
    });
    expect(screen.getByText("Fresh <fresh@x>")).toBeTruthy();
    expect(screen.queryByText(/Stale/)).toBeNull();
  });

  it("reports loading with no data after a url change", async () => {
    const { fn, calls } = controlledFetch();
    const guard = guardWith();
    const { result, rerender } = renderHook(
      ({ url }) => useSafeFetch(User, url, undefined, { fetch: fn }),
      { wrapper: wrapperFor(guard), initialProps: { url: "/a" } },
    );
    rerender({ url: "/b" });
    expect(calls.map((c) => [c.url, c.signal?.aborted])).toEqual([
      ["/a", true],
      ["/b", false],
    ]);
    expect(result.current).toMatchObject({ status: "loading", data: undefined });
    await act(async () => calls[1]!.respond({ id: 2, name: "B", emailAddress: "b" }));
    expect(result.current.data?.name).toBe("B");
  });

  it("works under React StrictMode double effects", async () => {
    const errors = vi.spyOn(console, "error");
    const { fn, calls } = controlledFetch();
    render(
      <StrictMode>
        <DriftShieldProvider guard={guardWith()}>
          <Profile fetchImpl={fn} />
        </DriftShieldProvider>
      </StrictMode>,
    );
    // Mount, simulated unmount, remount: the first request is aborted, the second is live.
    expect(calls).toHaveLength(2);
    expect(calls[0]!.signal?.aborted).toBe(true);
    expect(calls[1]!.signal?.aborted).toBe(false);
    await act(async () => {
      calls[0]!.respond({ id: 1, name: "Ghost", emailAddress: "ghost@x" });
      calls[1]!.respond({ id: 1, name: "Ada", emailAddress: "ada@x" });
    });
    expect(screen.getByText("Ada <ada@x>")).toBeTruthy();
    expect(errors).not.toHaveBeenCalled();
  });

  it("puts network errors in `error` without throwing", async () => {
    const { fn, calls } = controlledFetch();
    const cause = new TypeError("Failed to fetch");
    const { result } = renderHook(() => useSafeFetch(User, "/api/user", undefined, { fetch: fn }), {
      wrapper: wrapperFor(guardWith({ mode: "strict" })),
    });
    await act(async () => calls[0]!.fail(cause));
    expect(result.current).toMatchObject({ status: "error", data: undefined, ok: false });
    expect(result.current.error).toBeInstanceOf(SafeFetchError);
    expect(result.current.error).toMatchObject({ kind: "network", url: "/api/user", cause });
  });

  it("puts invalid JSON in `error`", async () => {
    const { fn, calls } = controlledFetch();
    render(
      <DriftShieldProvider guard={guardWith({ mode: "strict" })}>
        <Profile fetchImpl={fn} />
      </DriftShieldProvider>,
    );
    await act(async () => calls[0]!.respondText("<html>oops</html>"));
    expect(screen.getByRole("alert").textContent).toMatch(/^json: Invalid JSON/);
  });

  it("puts non-2xx statuses in `error`", async () => {
    const { fn, calls } = controlledFetch();
    const { result } = renderHook(() => useSafeFetch(User, "/api/user", undefined, { fetch: fn }), {
      wrapper: wrapperFor(guardWith()),
    });
    await act(async () => calls[0]!.respond({ message: "nope" }, 503));
    expect(result.current.error).toMatchObject({ kind: "http", status: 503 });
  });

  it("refetch keeps previous data while loading and aborts the request in flight", async () => {
    const { fn, calls } = controlledFetch();
    const { result } = renderHook(() => useSafeFetch(User, "/u", undefined, { fetch: fn }), {
      wrapper: wrapperFor(guardWith()),
    });
    await act(async () => calls[0]!.respond({ id: 1, name: "v1", emailAddress: "" }));
    act(() => result.current.refetch());
    expect(result.current).toMatchObject({ status: "loading", data: { name: "v1" } });
    act(() => result.current.refetch());
    expect(calls[1]!.signal?.aborted).toBe(true);
    await act(async () => calls[2]!.respond({ id: 1, name: "v2", emailAddress: "" }));
    expect(result.current).toMatchObject({ status: "success", data: { name: "v2" } });
  });

  it("passes init through and honours its signal", async () => {
    const { fn, calls } = controlledFetch();
    const outer = new AbortController();
    renderHook(
      () => useSafeFetch(User, "/u", { headers: { x: "1" }, signal: outer.signal }, { fetch: fn }),
      { wrapper: wrapperFor(guardWith()) },
    );
    expect(fn.mock.calls[0]![1]).toMatchObject({ headers: { x: "1" } });
    outer.abort();
    expect(calls[0]!.signal?.aborted).toBe(true);
  });
});
