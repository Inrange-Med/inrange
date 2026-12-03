// The app's own lint config (the website's config at the repo root ignores mobile/).
const { defineConfig } = require("eslint/config");
const expoConfig = require("eslint-config-expo/flat");

module.exports = defineConfig([expoConfig, { ignores: ["dist/*", ".expo/*", "android/*", "ios/*"] }]);
