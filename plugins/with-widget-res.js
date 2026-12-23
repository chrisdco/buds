/* eslint-disable @typescript-eslint/no-require-imports -- config plugins are CommonJS */
// Pictures and picker previews for the home screen widgets (docs/design.md
// "Widgets"): copies plugins/widget-res/res into the Android project. The
// drawables come from scripts/render-widget-art.mjs.
//
// raw/buds_widget_keep.xml matters: layouts name drawables as strings in
// JS, which the release build's resource shrinker can't see.
// It also keeps share_into_scheme: expo-sharing looks it up by name, and
// without it a place shared from Google Maps opens Home in release builds.
const fs = require("node:fs");
const path = require("node:path");
const { withDangerousMod } = require("expo/config-plugins");

module.exports = (config) =>
  withDangerousMod(config, [
    "android",
    (cfg) => {
      const to = path.join(cfg.modRequest.platformProjectRoot, "app/src/main/res");
      fs.cpSync(path.join(__dirname, "widget-res/res"), to, { recursive: true });
      return cfg;
    },
  ]);
