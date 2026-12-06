import { defineConfig } from "tsup";

export default defineConfig({
  // Two entries share one chunk so the query entry sees the same React context as the main one.
  entry: { index: "src/index.ts", query: "src/query/index.ts" },
  format: ["esm", "cjs"],
  splitting: true,
  dts: true,
  sourcemap: true,
  target: "es2020",
  external: ["react", "@tanstack/react-query", "driftshield"],
  // Marks the hooks as client code for React Server Components frameworks.
  banner: { js: '"use client";' },
});
