// e2e (https://e2e.com) pilot: the same flows as .maestro/, written as
// TypeScript tests against the same testIDs. Runs on a local emulator with
// a release build installed (`npx expo run:android --variant release`).
// Exact steps only for now: no model, no key.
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
