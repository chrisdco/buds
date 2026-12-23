// Points the site's "Get Buds" at the newest finished preview build
// (web/invite/lib/apk.js). Run after a new APK, then merge the change: the
// site publishes itself from main (web/invite/README.md).
//   node scripts/site-apk.mjs
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const FILE = new URL("../web/invite/lib/apk.js", import.meta.url);
const LINK = /https:\/\/expo\.dev\/accounts\/chrisdcosta\/projects\/buds\/builds\/[0-9a-f-]{36}/;

const out = execSync(
  "npx eas-cli build:list --platform android --build-profile preview --status finished --limit 1 --json --non-interactive",
  { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
);
const [build] = JSON.parse(out);
if (!build) throw new Error("No finished preview build found.");

const link = `https://expo.dev/accounts/chrisdcosta/projects/buds/builds/${build.id}`;
const before = readFileSync(FILE, "utf8");
if (!LINK.test(before)) throw new Error("No build link in web/invite/lib/apk.js to replace.");
const after = before.replace(LINK, link);
if (after === before) console.log(`Already on ${build.appVersion}: ${link}`);
else {
  writeFileSync(FILE, after);
  console.log(`Now ${build.appVersion}: ${link}`);
}
