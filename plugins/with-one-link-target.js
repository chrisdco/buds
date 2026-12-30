/* eslint-disable @typescript-eslint/no-require-imports -- config plugins are CommonJS */
// Invite links open Buds, not an "Open with: Buds or Buds" question.
// expo-alternate-app-icons copies the link filters onto every icon alias,
// so Android sees two places in the same app that open the link. The main
// activity already has them and is never disabled: aliases keep only the
// launcher entry. Listed before expo-alternate-app-icons in app.json,
// because the last plugin's manifest change runs first.
const { AndroidConfig, withAndroidManifest } = require("expo/config-plugins");

const LAUNCHER = "android.intent.category.LAUNCHER";

module.exports = (config) =>
  withAndroidManifest(config, (cfg) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(cfg.modResults);
    for (const alias of app["activity-alias"] ?? []) {
      alias["intent-filter"] = (alias["intent-filter"] ?? []).filter((f) =>
        f.category?.some((c) => c.$["android:name"] === LAUNCHER),
      );
    }
    return cfg;
  });
