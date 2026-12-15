// Device tests with e2e (https://e2e.com): TypeScript tests in e2e/ against
// the app's testIDs, on an emulator with a release build installed
// (docs/e2e.md). Exact steps only: no model, no key.
import { mobile } from "@e2e-dev/mobile";
import type { E2EConfig } from "e2e";

export default {
  tests: "e2e/**/*.e2e.ts",
  targets: [
    {
      name: "android",
      engine: mobile({
        platform: "android",
        // Any booted emulator; set E2E_DEVICE to pin one (e.g. emulator-5554).
        device: process.env.E2E_DEVICE,
        // The CI/older emulators settle slowly after a screen change.
        transition: 800,
      }),
      app: {
        bundleId: "com.buds.app",
        appPath: process.env.E2E_APK,
      },
    },
  ],
  workers: 1,
} satisfies E2EConfig;
