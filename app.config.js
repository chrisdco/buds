const { existsSync } = require("node:fs");
const { join } = require("node:path");

// app.json is the config. This only adds the Firebase file push needs on
// Android, when there is one: EAS hands it over as a file variable
// (GOOGLE_SERVICES_JSON), a local build looks for it next to this file.
// It's gitignored, since this repo is public. Without it the app builds and
// runs, and only push stays off. Setup: docs/releases.md.
module.exports = ({ config }) => {
  const local = join(__dirname, "google-services.json");
  const file = process.env.GOOGLE_SERVICES_JSON || (existsSync(local) ? local : null);
  return file ? { ...config, android: { ...config.android, googleServicesFile: file } } : config;
};
