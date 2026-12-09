import { createRemoteAliases, d } from "../src";
import { controlledFetch, guardWith } from "./helpers";

// Simulates an app without AsyncStorage: requiring it fails exactly like a missing module.
jest.mock("@react-native-async-storage/async-storage", () => {
  throw new Error("Cannot find module '@react-native-async-storage/async-storage'");
});

const User = d.object({ emailAddress: d.string() }, { name: "User" });
const URL_ = "https://config.example.com/aliases.json";

describe("RemoteAliases without AsyncStorage", () => {
  it("runs memory-only: works, caches in memory, reports nothing", async () => {
    const onDrift = jest.fn();
    const guard = guardWith({ onDrift });
    const { fn, calls } = controlledFetch();

    const ra = createRemoteAliases({ guard, url: URL_, fetch: fn, refreshIntervalMs: 0 });
    await calls[0]!.respond({ "User.emailAddress": ["mail_addr"] });
    await ra.ready;

    expect(ra.getState()).toMatchObject({ status: "ready", source: "remote", error: null });
    expect(guard.parse(User, { mail_addr: "a@b.c" }).emailAddress).toBe("a@b.c");
    expect(onDrift.mock.calls.filter(([i]) => i.path === "$remoteAliases")).toEqual([]);
    // Parsing through the runtime alias is itself reported, as usual.
    expect(onDrift).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "runtime_alias", receivedKey: "mail_addr" }),
      { schemaName: "User" },
    );

    // A second instance in the same runtime sees nothing cached: memory storage is per instance.
    const guard2 = guardWith();
    const second = createRemoteAliases({
      guard: guard2,
      url: URL_,
      fetch: fn,
      refreshIntervalMs: 0,
    });
    await calls[1]!.fail(new TypeError("Network request failed"));
    await second.ready;
    expect(second.getState()).toMatchObject({ status: "error", source: "none" });
    expect(guard2.parse(User, { mail_addr: "a@b.c" }).emailAddress).toBe("");

    ra.stop();
    second.stop();
  });
});
