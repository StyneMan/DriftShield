import { createRemoteAliases } from "../src";
import { controlledFetch, guardWith } from "./helpers";

type Listener = (state: {
  isConnected: boolean | null;
  isInternetReachable?: boolean | null;
}) => void;
const mockListeners: Listener[] = [];
const mockUnsubscribe = jest.fn();

jest.mock("@react-native-community/netinfo", () => ({
  __esModule: true,
  default: {
    addEventListener: (listener: Listener) => {
      mockListeners.push(listener);
      return mockUnsubscribe;
    },
  },
}));

describe("RemoteAliases with NetInfo installed", () => {
  it("refreshes when connectivity comes back, not on every event", async () => {
    const { fn, calls } = controlledFetch();
    const ra = createRemoteAliases({
      guard: guardWith(),
      url: "https://config.example.com/aliases.json",
      storage: null,
      fetch: fn,
      refreshIntervalMs: 0,
    });
    await calls[0]!.respond({});
    expect(mockListeners).toHaveLength(1);
    const emit = mockListeners[0]!;

    emit({ isConnected: true, isInternetReachable: true });
    expect(fn).toHaveBeenCalledTimes(1);
    emit({ isConnected: false, isInternetReachable: false });
    emit({ isConnected: true, isInternetReachable: null });
    expect(fn).toHaveBeenCalledTimes(2);

    ra.stop();
    expect(mockUnsubscribe).toHaveBeenCalledTimes(1);
  });

  it("can be turned off", () => {
    mockListeners.length = 0;
    const { fn } = controlledFetch();
    const ra = createRemoteAliases({
      guard: guardWith(),
      url: "https://config.example.com/aliases.json",
      storage: null,
      fetch: fn,
      refreshIntervalMs: 0,
      refreshOnReconnect: false,
    });
    expect(mockListeners).toHaveLength(0);
    ra.stop();
  });
});
