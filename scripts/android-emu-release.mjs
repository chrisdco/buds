// Local release build for the emulator: `npm run android:emu-release`.
//
// Same as `expo run:android --variant release`, but compiles native code for
// x86_64 only (the emulator's CPU). Left alone, Gradle builds all four ABIs
// from gradle.properties, roughly quadrupling the C++ work. Used for the
// e2e suite (docs/e2e.md); EAS builds keep their own ABI settings.
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const device = process.env.E2E_AVD ?? "buds_pixel";

const result = spawnSync(
  process.execPath,
  [
    path.join(root, "node_modules", "expo", "bin", "cli"),
    "run:android",
    "--variant",
    "release",
    "--no-bundler",
    "--device",
    device,
    ...process.argv.slice(2),
  ],
  {
    cwd: root,
    stdio: "inherit",
    env: { ...process.env, ORG_GRADLE_PROJECT_reactNativeArchitectures: "x86_64" },
  },
);
process.exit(result.status ?? 1);
