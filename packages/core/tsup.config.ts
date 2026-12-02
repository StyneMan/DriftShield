import { defineConfig } from "tsup";

export default defineConfig([
  {
    // ESM + CJS with type declarations for bundlers and Node.
    entry: { index: "src/index.ts" },
    format: ["esm", "cjs"],
    dts: true,
    sourcemap: true,
    target: "es2020",
    treeshake: true,
  },
  {
    // Minified IIFE for <script> tags: exposes window.DriftShield.
    entry: { index: "src/index.ts" },
    format: ["iife"],
    globalName: "DriftShield",
    minify: true,
    sourcemap: true,
    target: "es2020",
  },
]);
