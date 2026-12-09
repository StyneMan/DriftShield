import { AppState, type AppStateStatus } from "react-native";
import {
  createRemoteAliases,
  d,
  memoryStorage,
  type AliasStorage,
  type RemoteAliases,
} from "../src";
import { controlledFetch, flush, guardWith } from "./helpers";

jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest"),
);

const URL_ = "https://config.example.com/aliases.json";
const KEY = "aliases-test";
const User = d.object({ emailAddress: d.string() }, { name: "User" });

/** A storage whose reads resolve only when the test says so. */
function controlledStorage(initial: Record<string, string> = {}) {
  const items = new Map(Object.entries(initial));
  const reads: (() => void)[] = [];
  const storage: AliasStorage = {
    getItem: (key) => new Promise((resolve) => reads.push(() => resolve(items.get(key) ?? null))),
    setItem: jest.fn((key: string, value: string) => {
      items.set(key, value);
    }),
  };
  return { storage, items, releaseReads: () => reads.splice(0).forEach((r) => r()) };
}

function cached(aliases: unknown, savedAt = Date.UTC(2026, 0, 1)): string {
  return JSON.stringify({ v: 1, savedAt, aliases });
}

/** onDrift calls about RemoteAliases itself (parsing with a runtime alias reports too). */
function remoteIssues(onDrift: jest.Mock) {
  return onDrift.mock.calls.filter(([issue]) => issue.path === "$remoteAliases");
}

const instances: RemoteAliases[] = [];
function start(options: Parameters<typeof createRemoteAliases>[0]): RemoteAliases {
  const instance = createRemoteAliases({ refreshIntervalMs: 0, ...options });
  instances.push(instance);
  return instance;
}

afterEach(() => {
  instances.splice(0).forEach((i) => i.stop());
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe("createRemoteAliases", () => {
  it("applies cached aliases before the network call resolves", async () => {
    const guard = guardWith();
    const { fn, calls } = controlledFetch();
    const { storage, releaseReads } = controlledStorage({
      [KEY]: cached({ "User.emailAddress": ["mail_addr"] }),
    });
    const ra = start({ guard, url: URL_, storageKey: KEY, storage, fetch: fn });

    expect(fn).toHaveBeenCalledTimes(1);
    expect(guard.parse(User, { mail_addr: "a@b.c" }).emailAddress).toBe("");

    releaseReads();
    await flush();
    // The request is still pending, and the cached alias already works.
    expect(ra.getState()).toMatchObject({
      status: "loading",
      source: "cache",
      registered: 1,
      lastUpdated: new Date(Date.UTC(2026, 0, 1)),
    });
    expect(guard.parse(User, { mail_addr: "a@b.c" }).emailAddress).toBe("a@b.c");

    await calls[0]!.respond({ "User.emailAddress": ["mail_addr"] });
    expect(ra.getState()).toMatchObject({ status: "ready", source: "remote", error: null });
  });

  it("lets the remote map replace the cached one, and caches it", async () => {
    const guard = guardWith();
    const { fn, calls } = controlledFetch();
    const { storage, items, releaseReads } = controlledStorage({
      [KEY]: cached({ "User.emailAddress": ["old_mail"] }),
    });
    const ra = start({ guard, url: URL_, storageKey: KEY, storage, fetch: fn });
    releaseReads();
    await flush();
    expect(guard.parse(User, { old_mail: "old@x.y" }).emailAddress).toBe("old@x.y");

    await calls[0]!.respond({ "User.emailAddress": ["mail_addr"] });

    expect(guard.parse(User, { mail_addr: "new@x.y" }).emailAddress).toBe("new@x.y");
    // Replaced, not merged: the cached alias no longer applies.
    expect(guard.parse(User, { old_mail: "old@x.y" }).emailAddress).toBe("");
    expect(ra.getState()).toMatchObject({ status: "ready", source: "remote", registered: 1 });
    expect(JSON.parse(items.get(KEY)!)).toEqual({
      v: 1,
      savedAt: expect.any(Number),
      aliases: { "User.emailAddress": ["mail_addr"] },
    });
  });

  it("never lets a slow cache read override a newer remote map", async () => {
    const guard = guardWith();
    const { fn, calls } = controlledFetch();
    const { storage, releaseReads } = controlledStorage({
      [KEY]: cached({ "User.emailAddress": ["old_mail"] }),
    });
    const ra = start({ guard, url: URL_, storageKey: KEY, storage, fetch: fn });
    await calls[0]!.respond({ "User.emailAddress": ["mail_addr"] });
    releaseReads();
    await ra.ready;
    expect(ra.getState().source).toBe("remote");
    expect(guard.parse(User, { old_mail: "x" }).emailAddress).toBe("");
  });

  it.each([
    ["invalid JSON", "{ not json"],
    ["a JSON array", '[["mail_addr"]]'],
    ["JSON null", "null"],
  ])("ignores %s, keeps the cached map and reports it via onDrift", async (_label, body) => {
    const onDrift = jest.fn();
    const onError = jest.fn();
    const guard = guardWith({ onDrift });
    const { fn, calls } = controlledFetch();
    const storage = memoryStorage();
    await storage.setItem(KEY, cached({ "User.emailAddress": ["mail_addr"] }));
    const ra = start({ guard, url: URL_, storageKey: KEY, storage, fetch: fn, onError });

    await calls[0]!.respond(body);
    await ra.ready;

    expect(guard.parse(User, { mail_addr: "a@b.c" }).emailAddress).toBe("a@b.c");
    expect(ra.getState()).toMatchObject({ status: "error", source: "cache" });
    const reported = remoteIssues(onDrift);
    expect(reported).toHaveLength(1);
    expect(reported[0]).toEqual([
      expect.objectContaining({ kind: "invalid", path: "$remoteAliases" }),
      { schemaName: "RemoteAliases", url: URL_ },
    ]);
    expect(reported[0]![0].message).toContain(ra.getState().error);
    expect(onError).toHaveBeenCalledWith(expect.stringContaining(URL_));
  });

  it("applies the valid entries of a partly malformed map and reports the rest", async () => {
    const onDrift = jest.fn();
    const guard = guardWith({ onDrift });
    const { fn, calls } = controlledFetch();
    const ra = start({ guard, url: URL_, storage: null, fetch: fn });

    await calls[0]!.respond({
      "User.emailAddress": ["mail_addr"],
      "User.name": "full_name",
      "User.age": ["years", 3],
    });

    expect(guard.parse(User, { mail_addr: "a@b.c" }).emailAddress).toBe("a@b.c");
    expect(ra.getState()).toMatchObject({ status: "ready", registered: 1 });
    expect(ra.getState().error).toMatch(/ignored 2 malformed entries.*User\.name, User\.age/);
    expect(onDrift).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "invalid", path: "$remoteAliases" }),
      { schemaName: "RemoteAliases", url: URL_ },
    );
  });

  it("reports HTTP and network failures without throwing", async () => {
    const onError = jest.fn();
    const { fn, calls } = controlledFetch();
    const ra = start({ guard: guardWith(), url: URL_, storage: null, fetch: fn, onError });

    await calls[0]!.respond("Internal Server Error", 500);
    expect(ra.getState()).toMatchObject({ status: "error", source: "none" });
    expect(onError).toHaveBeenLastCalledWith(expect.stringContaining("HTTP 500"));

    const next = ra.refresh();
    await calls[1]!.fail(new TypeError("Network request failed"));
    await expect(next).resolves.toMatchObject({ status: "error" });
    expect(onError).toHaveBeenLastCalledWith(expect.stringContaining("Network request failed"));
  });

  it("refreshes when the app returns to the foreground", async () => {
    let onChange: ((state: AppStateStatus) => void) | undefined;
    const remove = jest.fn();
    jest.spyOn(AppState, "addEventListener").mockImplementation((_type, handler) => {
      onChange = handler as (state: AppStateStatus) => void;
      return { remove } as unknown as ReturnType<typeof AppState.addEventListener>;
    });
    const guard = guardWith();
    const { fn, calls } = controlledFetch();
    const ra = start({ guard, url: URL_, storage: null, fetch: fn });
    await calls[0]!.respond({});
    expect(guard.parse(User, { mail_addr: "a@b.c" }).emailAddress).toBe("");

    onChange!("background");
    expect(fn).toHaveBeenCalledTimes(1);
    onChange!("active");
    expect(fn).toHaveBeenCalledTimes(2);
    onChange!("active"); // already active: no extra request
    expect(fn).toHaveBeenCalledTimes(2);

    await calls[1]!.respond({ "User.emailAddress": ["mail_addr"] });
    expect(guard.parse(User, { mail_addr: "a@b.c" }).emailAddress).toBe("a@b.c");

    ra.stop();
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it("refreshes on the interval and stops cleanly", async () => {
    // React Native's jest preset resolves promises through setImmediate: leave it real.
    jest.useFakeTimers({ doNotFake: ["setImmediate"] });
    const { fn, calls } = controlledFetch();
    const ra = start({
      guard: guardWith(),
      url: URL_,
      storage: null,
      fetch: fn,
      refreshIntervalMs: 60_000,
    });
    await calls[0]!.respond({});
    jest.advanceTimersByTime(60_000);
    expect(fn).toHaveBeenCalledTimes(2);

    ra.stop();
    expect(calls[1]!.signal?.aborted).toBe(true);
    jest.advanceTimersByTime(600_000);
    expect(fn).toHaveBeenCalledTimes(2);
    await expect(ra.refresh()).resolves.toMatchObject({ status: "idle" });
  });

  it("shares one request between concurrent refreshes", async () => {
    const { fn, calls } = controlledFetch();
    const ra = start({ guard: guardWith(), url: URL_, storage: null, fetch: fn });
    const a = ra.refresh();
    const b = ra.refresh();
    expect(fn).toHaveBeenCalledTimes(1);
    await calls[0]!.respond({});
    expect(await a).toBe(await b);
  });

  it("keeps baseAliases across updates", async () => {
    const guard = guardWith();
    const { fn, calls } = controlledFetch();
    start({
      guard,
      url: URL_,
      storage: null,
      fetch: fn,
      baseAliases: { "User.emailAddress": ["e_mail"] },
    });
    expect(guard.parse(User, { e_mail: "base" }).emailAddress).toBe("base");
    await calls[0]!.respond({ "User.emailAddress": ["mail_addr"] });
    expect(guard.parse(User, { e_mail: "base" }).emailAddress).toBe("base");
    expect(guard.parse(User, { mail_addr: "remote" }).emailAddress).toBe("remote");
  });

  it("uses AsyncStorage by default when it is installed", async () => {
    const AsyncStorage = jest.requireMock<{ default: AliasStorage }>(
      "@react-native-async-storage/async-storage",
    ).default;
    await AsyncStorage.setItem(KEY, cached({ "User.emailAddress": ["mail_addr"] }));
    const guard = guardWith();
    const { fn, calls } = controlledFetch();
    const ra = start({ guard, url: URL_, storageKey: KEY, fetch: fn });
    await flush();
    expect(ra.getState().source).toBe("cache");
    expect(guard.parse(User, { mail_addr: "a@b.c" }).emailAddress).toBe("a@b.c");

    await calls[0]!.respond({ "User.emailAddress": ["mail_address_v2"] });
    expect(JSON.parse((await AsyncStorage.getItem(KEY))!).aliases).toEqual({
      "User.emailAddress": ["mail_address_v2"],
    });
  });

  it("reports an unreadable cache and carries on", async () => {
    const onError = jest.fn();
    const storage = memoryStorage();
    await storage.setItem(KEY, "garbage");
    const { fn, calls } = controlledFetch();
    const ra = start({
      guard: guardWith(),
      url: URL_,
      storageKey: KEY,
      storage,
      fetch: fn,
      onError,
    });
    await calls[0]!.respond({ "User.emailAddress": ["mail_addr"] });
    await ra.ready;
    expect(onError).toHaveBeenCalledWith(expect.stringContaining("unreadable cached"));
    expect(ra.getState()).toMatchObject({ status: "ready", source: "remote" });
  });
});
