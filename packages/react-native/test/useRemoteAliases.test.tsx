import { act, render, renderHook, screen } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { Text } from "react-native";
import { d, DriftShieldProvider, useRemoteAliases, useSafeFetch } from "../src";
import { controlledFetch, guardWith } from "./helpers";

const URL_ = "https://config.example.com/aliases.json";
const User = d.object({ emailAddress: d.string() }, { name: "User" });

describe("useRemoteAliases", () => {
  it("exposes status, lastUpdated and refresh, using the provider's guard", async () => {
    const guard = guardWith();
    const { fn, calls } = controlledFetch();
    const wrapper = ({ children }: { children?: ReactNode }) => (
      <DriftShieldProvider guard={guard}>{children}</DriftShieldProvider>
    );
    const { result, unmount } = await renderHook(
      () => useRemoteAliases({ url: URL_, storage: null, fetch: fn, refreshIntervalMs: 0 }),
      { wrapper },
    );
    expect(result.current).toMatchObject({ status: "loading", lastUpdated: null });

    await act(() => calls[0]!.respond({ "User.emailAddress": ["mail_addr"] }));
    expect(result.current.status).toBe("ready");
    expect(result.current.lastUpdated).toBeInstanceOf(Date);
    expect(guard.parse(User, { mail_addr: "x" }).emailAddress).toBe("x");

    let refreshed: Promise<unknown> | undefined;
    await act(async () => {
      refreshed = result.current.refresh();
    });
    expect(result.current.status).toBe("loading");
    await act(() => calls[1]!.respond("nope", 503));
    await expect(refreshed).resolves.toMatchObject({ status: "error" });
    expect(result.current).toMatchObject({ status: "error", source: "remote" });

    await unmount();
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("makes a renamed field render once the remote map has the alias", async () => {
    const guard = guardWith();
    const aliases = controlledFetch();
    const api = controlledFetch();

    function Screen() {
      const remote = useRemoteAliases({
        url: URL_,
        storage: null,
        fetch: aliases.fn,
        refreshIntervalMs: 0,
      });
      const { data, refetch } = useSafeFetch(User, "/user", undefined, { fetch: api.fn });
      return (
        <>
          <Text testID="email">{data?.emailAddress || "(no email)"}</Text>
          <Text onPress={() => void remote.refresh().then(refetch)}>{remote.status}</Text>
        </>
      );
    }
    await render(
      <DriftShieldProvider guard={guard}>
        <Screen />
      </DriftShieldProvider>,
    );

    await act(() => aliases.calls[0]!.respond({}));
    await act(() => api.calls[0]!.respond({ mail_addr: "ada@example.com" }));
    expect(screen.getByTestId("email").props.children).toBe("(no email)");

    // The server's alias map is updated; the app picks it up without a rebuild.
    await act(async () => {
      screen.getByText("ready").props.onPress();
    });
    await act(() => aliases.calls[1]!.respond({ "User.emailAddress": ["mail_addr"] }));
    await act(() => api.calls[1]!.respond({ mail_addr: "ada@example.com" }));
    expect(screen.getByTestId("email").props.children).toBe("ada@example.com");
  });

  it("throws a helpful error without a guard", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    await expect(renderHook(() => useRemoteAliases({ url: URL_ }))).rejects.toThrow(
      /needs a guard/,
    );
    jest.restoreAllMocks();
  });
});
