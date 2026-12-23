const { existsSync } = require("node:fs");
const { join } = require("node:path");

// Everything lives in app.json; this adds what depends on the machine or
// the kind of build.
//
// Firebase, for push on Android: EAS hands over google-services.json as a
// file variable (GOOGLE_SERVICES_JSON), a local build looks for it next to
// this file. It's gitignored, since this repo is public. Without it the app
// builds and runs, and only push stays off. Setup: docs/releases.md.
//
// BUDS_E2E=1 (set by .github/workflows/e2e.yml) builds the release APK the
// e2e suite runs against:
//  - OTA updates off, so a newer update on a channel can't replace the JS
//    under test.
//  - Cleartext HTTP allowed, so the emulator can reach the local Supabase
//    stack at http://10.0.2.2. Never set for real builds.
module.exports = ({ config: base }) => {
  const local = join(__dirname, "google-services.json");
  const firebase = process.env.GOOGLE_SERVICES_JSON || (existsSync(local) ? local : null);
  const config = firebase ? { ...base, android: { ...base.android, googleServicesFile: firebase } } : base;

  if (process.env.BUDS_E2E !== "1") return config;
  const plugins = (config.plugins ?? []).map((p) =>
    Array.isArray(p) && p[0] === "expo-build-properties"
      ? [p[0], { ...p[1], android: { ...p[1]?.android, usesCleartextTraffic: true } }]
      : p,
  );
  return { ...config, plugins, updates: { ...config.updates, enabled: false } };
};
