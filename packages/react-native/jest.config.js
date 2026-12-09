// @ts-check
// Jest with React Native's own preset: the react-native environment, its native module mocks and
// its Babel preset (which also strips the TypeScript in src and test).

/** pnpm keeps packages under node_modules/.pnpm/<name>@<version>/node_modules/<name>. */
const transformed = [
  "(jest-)?react-native",
  "@react-native(-community)?",
  "@react-native-async-storage",
  "@react-native-community",
  "@testing-library",
  "test-renderer",
].join("|");

/** @type {import("jest").Config} */
export default {
  preset: "@react-native/jest-preset",
  testMatch: ["<rootDir>/test/**/*.test.{ts,tsx}"],
  transform: {
    "^.+\\.(js|jsx|ts|tsx)$": ["babel-jest", { presets: ["module:@react-native/babel-preset"] }],
  },
  transformIgnorePatterns: [`node_modules/(?!(\\.pnpm/[^/]+/node_modules/)?(${transformed})/)`],
  // The preset maps react-native to whichever copy *it* resolves, and pnpm may hand it another
  // workspace project's version (with a different React): "Invalid hook call". Pin both to ours.
  moduleNameMapper: {
    "^react-native/react-private-interface$":
      "<rootDir>/node_modules/react-native/src/react-private-interface.js",
    "^react-native/setup-env$": "<rootDir>/node_modules/react-native/src/setup-env.js",
    "^react-native($|/.*)": "<rootDir>/node_modules/react-native$1",
    "^react$": "<rootDir>/node_modules/react",
    "^react/(.*)$": "<rootDir>/node_modules/react/$1",
  },
  setupFilesAfterEnv: ["<rootDir>/test/setup.ts"],
  // On a cold cache the first render in a file also Babel-transforms React Native itself.
  testTimeout: 30000,
};
