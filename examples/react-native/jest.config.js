// jest-expo, adjusted for this pnpm monorepo (see metro.config.js for the same reasoning):
// react and AsyncStorage always come from this app, never from a workspace package's dev copy.
const transformed = [
  "(jest-)?react-native",
  "@react-native(-community)?",
  "@react-native-async-storage",
  "expo(nent)?",
  "@expo(nent)?",
  "expo-[^/]+",
  "@expo-google-fonts",
  "@testing-library",
  "test-renderer",
].join("|");

/** @type {import("jest").Config} */
module.exports = {
  preset: "jest-expo",
  testMatch: ["<rootDir>/test/**/*.test.{ts,tsx}"],
  transformIgnorePatterns: [`node_modules/(?!(\\.pnpm/[^/]+/node_modules/)?(${transformed})/)`],
  moduleNameMapper: {
    "^react$": "<rootDir>/node_modules/react",
    "^react/(.*)$": "<rootDir>/node_modules/react/$1",
    "^@react-native-async-storage/async-storage$":
      "<rootDir>/node_modules/@react-native-async-storage/async-storage/jest/async-storage-mock",
    // Not installed in this app: DriftShield's optional require of it must fail, as on device.
    "^@react-native-community/netinfo$": "<rootDir>/node_modules/@react-native-community/netinfo",
  },
  testTimeout: 30000,
};
