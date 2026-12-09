// @ts-check
import js from "@eslint/js";
import prettier from "eslint-config-prettier";
import pluginVue from "eslint-plugin-vue";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "**/dist/**",
      "**/coverage/**",
      "**/node_modules/**",
      "**/.angular/**",
      "**/out-tsc/**",
      "examples/*/public/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  ...pluginVue.configs["flat/recommended"],
  {
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      eqeqeq: ["error", "always"],
      "no-console": ["error", { allow: ["warn", "error", "info"] }],
    },
  },
  {
    // React rules only where React lives: Vue composables also start with "use".
    files: [
      "packages/react/**/*.{ts,tsx}",
      "packages/react-native/**/*.{ts,tsx}",
      "examples/react/**/*.{ts,tsx}",
      "examples/react-native/**/*.{ts,tsx}",
    ],
    ...reactHooks.configs.flat.recommended,
  },
  {
    files: ["**/*.vue"],
    languageOptions: { parserOptions: { parser: tseslint.parser } },
  },
  {
    files: ["examples/**/*.{js,ts,tsx,vue}"],
    languageOptions: { globals: { ...globals.browser } },
  },
  {
    files: ["**/*.config.{js,ts}", "**/test/**", "**/scripts/**"],
    languageOptions: { globals: { ...globals.node } },
  },
  {
    // Expo loads metro.config.js and jest.config.js as CommonJS.
    files: ["examples/react-native/*.config.js"],
    languageOptions: { sourceType: "commonjs" },
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
  {
    // Test files define small fixture components inline.
    files: ["**/test/**"],
    rules: { "vue/one-component-per-file": "off" },
  },
  prettier,
);
