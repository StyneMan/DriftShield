// Expo's Metro config, plus one fix for this pnpm monorepo.
//
// The workspace packages (driftshield-react-native, driftshield-react) have their own
// node_modules with dev copies of react, react-native and the optional native modules. Metro
// would bundle those copies when it resolves from inside the packages, giving two Reacts
// ("Invalid hook call"). These modules are resolved from this app instead, exactly as they are
// for an app that installs driftshield-react-native from npm. A module the app does not install
// (here @react-native-community/netinfo) then fails to resolve, and Metro turns DriftShield's
// optional `require` of it into a stub, which is what this example proves bundles.
const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");

const projectRoot = __dirname;
const config = getDefaultConfig(projectRoot);

const fromApp =
  /^(react|react-native|@react-native-async-storage\/async-storage|@react-native-community\/netinfo)(\/.*)?$/;

const upstream = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const resolve = upstream ?? context.resolveRequest;
  if (fromApp.test(moduleName)) {
    return resolve(
      { ...context, originModulePath: path.join(projectRoot, "package.json") },
      moduleName,
      platform,
    );
  }
  return resolve(context, moduleName, platform);
};

module.exports = config;
