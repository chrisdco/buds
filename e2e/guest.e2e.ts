// A friend in a browser, seen from the app: this phone joins a trip where Sam
// shares from the browser page (web/tests/friend.mjs runs its real code).
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";

import { test } from "@e2e-dev/mobile";
import { expect } from "e2e";

import { MUMBAI, openHome } from "./helpers";

test("a browser guest: on the map, paused, stopped, gone", async ({ app, device, screen }) => {
  const friend = spawn("node", ["web/tests/friend.mjs"], {
    env: { ...process.env, SUPABASE_URL: "http://127.0.0.1:54331", SUPABASE_ANON_KEY: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY },
    stdio: ["pipe", "pipe", "inherit"],
  });
  const sam = (does: string) => friend.stdin.write(`${does}\n`);
  try {
    const [line] = (await once(createInterface({ input: friend.stdout }), "line")) as [string];
    const trip = JSON.parse(line) as { code: string; sam: string };
    const row = screen.getByTestId(`member-card-${trip.sam}`);

    await device.setLocation(MUMBAI);
    await openHome(app, screen);

    await test.step("join, and see them live with a Browser mark", async () => {
      await device.openLink(`buds://join/${trip.code}`, { app: "com.buds.app" });
      const name = screen.getByTestId("deeplink-join-name");
      await expect(name.or(screen.getByTestId("room-invite"))).toBeVisible({ timeout: 30_000 });
      if (await name.isVisible()) {
        await name.fill("Tester");
        await screen.getByTestId("deeplink-join-submit").tap();
      }
      await expect(screen.getByTestId("room-invite")).toBeVisible({ timeout: 20_000 });
      await expect(row).toBeVisible({ timeout: 30_000 });
      await expect(screen.getByText(/^Browser · Moving/)).toBeVisible({ timeout: 15_000 });
    });
    await test.step("their phone locks: paused, then back", async () => {
      sam("hide");
      await expect(screen.getByText(/^Browser · Paused/)).toBeVisible({ timeout: 15_000 });
      sam("show");
      await expect(screen.getByText(/^Browser · Moving/)).toBeVisible({ timeout: 15_000 });
    });
    await test.step("they tap Stop: paused", async () => {
      sam("stop");
      await expect(screen.getByText(/^Browser · Paused/)).toBeVisible({ timeout: 15_000 });
    });
    await test.step("they leave: off the list", async () => {
      sam("leave");
      await expect(row).toBeHidden({ timeout: 15_000 });
    });
  } finally {
    friend.kill();
  }
});
