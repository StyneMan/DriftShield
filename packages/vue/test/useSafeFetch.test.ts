import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h, nextTick, ref, type PropType } from "vue";
import { d, SafeFetchError, useSafeFetch, type SafeFetchOptions } from "../src";
import { controlledFetch, guardWith, mountWith, withSetup } from "./helpers";

const User = d.object(
  { id: d.int(), name: d.string(), emailAddress: d.string() },
  { name: "User" },
);

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** A profile view: renders status, then the email. */
const Profile = defineComponent({
  props: {
    url: { type: String as PropType<string | null>, default: "/api/user" },
    fetchImpl: { type: Function as PropType<SafeFetchOptions["fetch"]>, default: undefined },
  },
  setup(props) {
    const { status, data, error } = useSafeFetch(User, () => props.url, undefined, {
      fetch: props.fetchImpl,
    });
    return () => {
      if (status.value === "idle") return h("p", "idle");
      if (status.value === "error")
        return h("p", { role: "alert" }, `${error.value?.kind}: ${error.value?.message}`);
      if (!data.value) return h("p", "loading");
      return h(
        "p",
        { class: "email" },
        `${data.value.name} <${data.value.emailAddress.toLowerCase()}>`,
      );
    };
  },
});

describe("useSafeFetch", () => {
  it("goes loading -> success using the global fetch, forwarding the url to onDrift", async () => {
    const { fn, calls } = controlledFetch();
    vi.stubGlobal("fetch", fn);
    const onDrift = vi.fn();
    const { result } = withSetup(() => useSafeFetch(User, "/api/user"), guardWith({ onDrift }));

    expect(result.status.value).toBe("loading");
    expect(result.data.value).toBeUndefined();
    calls[0]!.respond({ id: "7", name: "Ada", emailAddress: "A@B.C" });
    await flushPromises();

    expect(result.status.value).toBe("success");
    expect(result.ok.value).toBe(true);
    expect(result.error.value).toBeNull();
    expect(result.data.value).toEqual({ id: 7, name: "Ada", emailAddress: "A@B.C" });
    expect(result.issues.value).toEqual([expect.objectContaining({ kind: "coerced", path: "id" })]);
    expect(onDrift).toHaveBeenCalledWith(expect.objectContaining({ kind: "coerced" }), {
      schemaName: "User",
      url: "/api/user",
    });
  });

  it.each(["emailAddress", "email_address", "emailaddress"])(
    "renders the email when the key is %s",
    async (key) => {
      const { fn, calls } = controlledFetch();
      const wrapper = mountWith(Profile, guardWith(), { fetchImpl: fn });
      expect(wrapper.text()).toBe("loading");
      calls[0]!.respond({ id: 1, name: "Ada", [key]: "Ada@Example.com" });
      await flushPromises();
      expect(wrapper.get(".email").text()).toBe("Ada <ada@example.com>");
    },
  );

  it("a null url is idle and fetches nothing", async () => {
    const { fn } = controlledFetch();
    const { result } = withSetup(() => useSafeFetch(User, null, undefined, { fetch: fn }));
    await flushPromises();
    expect(result.status.value).toBe("idle");
    expect(result.data.value).toBeUndefined();
    expect(result.ok.value).toBe(false);
    expect(result.error.value).toBeNull();
    expect(fn).not.toHaveBeenCalled();
  });

  it("aborts the previous request when the url changes and ignores its late response", async () => {
    const { fn, calls } = controlledFetch();
    const wrapper = mountWith(Profile, guardWith(), { fetchImpl: fn, url: "/api/users/1" });
    await wrapper.setProps({ url: "/api/users/2" });

    expect(calls.map((c) => [c.url, c.signal?.aborted])).toEqual([
      ["/api/users/1", true],
      ["/api/users/2", false],
    ]);
    calls[0]!.respond({ id: 1, name: "Stale", emailAddress: "stale@x" });
    calls[1]!.respond({ id: 2, name: "Fresh", emailAddress: "fresh@x" });
    await flushPromises();
    expect(wrapper.get(".email").text()).toBe("Fresh <fresh@x>");
  });

  it("watches a ref url and goes idle when it becomes null", async () => {
    const { fn, calls } = controlledFetch();
    const url = ref<string | null>("/a");
    const { result } = withSetup(() => useSafeFetch(User, url, undefined, { fetch: fn }));
    calls[0]!.respond({ id: 1, name: "A", emailAddress: "a" });
    await flushPromises();
    expect(result.data.value?.name).toBe("A");

    url.value = "/b";
    await nextTick();
    expect(calls[1]!.url).toBe("/b");
    expect(result.status.value).toBe("loading");
    expect(result.data.value).toBeUndefined();

    url.value = null;
    await nextTick();
    expect(calls[1]!.signal?.aborted).toBe(true);
    expect(result.status.value).toBe("idle");
  });

  it("aborts on unmount and never updates state afterwards", async () => {
    const errors = vi.spyOn(console, "error");
    const warns = vi.spyOn(console, "warn");
    const { fn, calls } = controlledFetch();
    const { result, wrapper } = withSetup(() =>
      useSafeFetch(User, "/api/user", undefined, { fetch: fn }),
    );
    wrapper.unmount();
    expect(calls[0]!.signal?.aborted).toBe(true);

    // Even a fetch that ignores the signal and resolves late must be dropped.
    calls[0]!.respond({ id: 1, name: "late", emailAddress: "x" });
    await flushPromises();
    expect(result.status.value).toBe("loading");
    expect(result.data.value).toBeUndefined();
    expect(errors).not.toHaveBeenCalled();
    expect(warns).not.toHaveBeenCalled();
  });

  it("puts network errors in `error` and does not throw, even in strict mode", async () => {
    const { fn, calls } = controlledFetch();
    const cause = new TypeError("Failed to fetch");
    const wrapper = mountWith(Profile, guardWith({ mode: "strict" }), { fetchImpl: fn });
    calls[0]!.fail(cause);
    await flushPromises();
    expect(wrapper.get("[role=alert]").text()).toBe("network: Request failed: Failed to fetch");
  });

  it("exposes network error details", async () => {
    const { fn, calls } = controlledFetch();
    const cause = new TypeError("Failed to fetch");
    const { result } = withSetup(() => useSafeFetch(User, "/u", undefined, { fetch: fn }));
    calls[0]!.fail(cause);
    await flushPromises();
    expect(result.status.value).toBe("error");
    expect(result.data.value).toBeUndefined();
    expect(result.error.value).toBeInstanceOf(SafeFetchError);
    expect(result.error.value).toMatchObject({ kind: "network", url: "/u", cause });
  });

  it("puts invalid JSON in `error`", async () => {
    const { fn, calls } = controlledFetch();
    const wrapper = mountWith(Profile, guardWith({ mode: "strict" }), { fetchImpl: fn });
    calls[0]!.respondText("<html>oops</html>");
    await flushPromises();
    expect(wrapper.get("[role=alert]").text()).toMatch(/^json: Invalid JSON/);
  });

  it("puts non-2xx statuses in `error`", async () => {
    const { fn, calls } = controlledFetch();
    const { result } = withSetup(() => useSafeFetch(User, "/u", undefined, { fetch: fn }));
    calls[0]!.respond({ message: "nope" }, 503);
    await flushPromises();
    expect(result.error.value).toMatchObject({ kind: "http", status: 503 });
  });

  it("refetch keeps previous data while loading and aborts the request in flight", async () => {
    const { fn, calls } = controlledFetch();
    const { result } = withSetup(() => useSafeFetch(User, "/u", undefined, { fetch: fn }));
    calls[0]!.respond({ id: 1, name: "v1", emailAddress: "" });
    await flushPromises();

    result.refetch();
    await nextTick();
    expect(result.status.value).toBe("loading");
    expect(result.data.value?.name).toBe("v1");
    result.refetch();
    await nextTick();
    expect(calls[1]!.signal?.aborted).toBe(true);

    calls[2]!.respond({ id: 1, name: "v2", emailAddress: "" });
    await flushPromises();
    expect(result.status.value).toBe("success");
    expect(result.data.value?.name).toBe("v2");
  });

  it("passes init through and honours its signal", () => {
    const { fn, calls } = controlledFetch();
    const outer = new AbortController();
    withSetup(() =>
      useSafeFetch(User, "/u", { headers: { x: "1" }, signal: outer.signal }, { fetch: fn }),
    );
    expect(calls[0]!.init).toMatchObject({ headers: { x: "1" } });
    outer.abort();
    expect(calls[0]!.signal?.aborted).toBe(true);
  });
});
