/* The app shares the web app's services, types, validation and brand tokens (../src, ../brand) instead of
   copying them, so both always speak to the API the same way. Metro watches those folders; tsconfig paths
   map @/ to ../src, except the browser-only modules, which resolve to native shims in src/shims.
   Shared files must use the APP's packages (one React, one react-native): the website's node_modules is
   blocked, and the app's node_modules is where every package resolves from. */
const path = require("path");
const { getDefaultConfig } = require("expo/metro-config");

const projectRoot = __dirname;
const repoRoot = path.resolve(projectRoot, "..");
const config = getDefaultConfig(projectRoot);

const escape = (p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
config.watchFolders = [path.join(repoRoot, "src"), path.join(repoRoot, "brand")];
config.resolver.nodeModulesPaths = [path.join(projectRoot, "node_modules")];
const webModules = new RegExp(`^${escape(path.join(repoRoot, "node_modules"))}[\\/\\\\].*`);
const blocked = config.resolver.blockList;
config.resolver.blockList = blocked ? [].concat(blocked, webModules) : webModules;

// Expo Router's native tabs pull in expo-symbols and ~15 MB of icon fonts; the app uses classic tabs
const stubs = { "expo-symbols": path.join(projectRoot, "src/shims/vendor/expo-symbols.ts") };
const resolve = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) =>
  stubs[moduleName]
    ? { type: "sourceFile", filePath: stubs[moduleName] }
    : (resolve ?? context.resolveRequest)(context, moduleName, platform);

module.exports = config;
