import * as base from "driftshield-react";
import * as native from "../src";

describe("package surface", () => {
  it("re-exports everything from driftshield-react", () => {
    for (const name of Object.keys(base)) {
      expect(native).toHaveProperty(name);
      // Same objects, except DriftBoundary which renders with View/Text.
      if (name !== "DriftBoundary")
        expect(native[name as keyof typeof native]).toBe(base[name as keyof typeof base]);
    }
    expect(native.DriftBoundary).not.toBe(base.DriftBoundary);
  });

  it("adds the React Native APIs", () => {
    expect(typeof native.createRemoteAliases).toBe("function");
    expect(typeof native.useRemoteAliases).toBe("function");
    expect(typeof native.DriftDevPanel).toBe("function");
    expect(typeof native.memoryStorage).toBe("function");
  });
});
