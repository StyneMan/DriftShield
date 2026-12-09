import { defineConfig, type Options } from "tsup";

const shared: Options = {
  entry: { index: "src/index.ts", query: "src/query.ts" },
  dts: true,
  sourcemap: true,
  target: "es2020",
  external: [
    "react",
    "react-native",
    "driftshield",
    "driftshield-react",
    "driftshield-react/query",
    "@react-native-async-storage/async-storage",
    "@react-native-community/netinfo",
  ],
};

export default defineConfig([
  {
    // React Native, Jest and Node. Plain `.js` (not `.cjs`) so Metro versions without "cjs" in
    // sourceExts resolve it, and CommonJS so the optional `require()` calls for AsyncStorage and
    // NetInfo stay literal: Metro only treats a dependency as optional when it sees
    // `require("...")` inside `try`. esbuild's ESM output would rewrite it to `__require`.
    ...shared,
    format: ["cjs"],
    outDir: "dist/cjs",
    // scripts/postbuild.mjs then marks dist/cjs as CommonJS and renames the .d.cts files.
    outExtension: () => ({ js: ".js" }),
  },
  {
    // Web bundlers (react-native-web). AsyncStorage is not auto-detected here: pass `storage`.
    ...shared,
    format: ["esm"],
    outDir: "dist/esm",
  },
]);
