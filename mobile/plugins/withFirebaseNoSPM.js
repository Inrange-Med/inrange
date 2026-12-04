/* React Native Firebase refuses Swift Package Manager together with static frameworks (which it needs):
   its pods then resolve Firebase through CocoaPods instead. Writes `$RNFirebaseDisableSPM = true` at the top
   of the generated Podfile (Expo regenerates ios/, so this cannot be a hand edit). */
const { withDangerousMod } = require("expo/config-plugins");
const fs = require("fs");
const path = require("path");

module.exports = function withFirebaseNoSPM(config) {
  return withDangerousMod(config, [
    "ios",
    (cfg) => {
      const podfile = path.join(cfg.modRequest.platformProjectRoot, "Podfile");
      const text = fs.readFileSync(podfile, "utf8");
      if (!text.includes("$RNFirebaseDisableSPM")) {
        fs.writeFileSync(podfile, `$RNFirebaseDisableSPM = true\n${text}`);
      }
      return cfg;
    },
  ]);
};
