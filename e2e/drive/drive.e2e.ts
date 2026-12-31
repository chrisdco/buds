// Two people on the road: the emulator joins a trip a scripted friend
// (bud.ts) started, and both drive. Looks at what can't be checked without
// movement: live positions, cars, ride along, SOS, no signal, the replay.
//
// Every step runs even when an earlier one failed, takes a picture, and
// writes a line to drive-results/report.txt.
import { execFileSync, spawn } from "node:child_process";
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";

import { test } from "@e2e-dev/mobile";
import { expect } from "e2e";

import { openHome } from "../helpers";
import { Bud, Road, START } from "./bud";

const OUT = "drive-results";
const adb = (...args: string[]) => execFileSync("adb", args, { maxBuffer: 64 * 1024 * 1024 });
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

test("drive with a friend", async ({ app, device, screen }) => {
  test.setTimeout(12 * 60_000);
  mkdirSync(OUT, { recursive: true });
  const failed: string[] = [];
  let n = 0;
  const step = async (name: string, run: () => Promise<void>) => {
    n++;
    let line = `ok ${name}`;
    try {
      await test.step(name, run);
    } catch (e) {
      failed.push(name);
      line = `FAILED ${name}: ${String((e as Error).message ?? e).split("\n").slice(0, 3).join(" ")}`;
    }
    try {
      writeFileSync(`${OUT}/${String(n).padStart(2, "0")}-${name.replace(/[^a-z0-9]+/gi, "-")}.png`, adb("exec-out", "screencap", "-p"));
    } catch {
      line += " (no picture)";
    }
    appendFileSync(`${OUT}/report.txt`, `${line}\n`);
  };

  const road = await Road.load();
  const asha = new Bud("Asha", road, 250);
  let driving: ReturnType<typeof setInterval> | null = null;
  const map = () => expect(screen.getByTestId("room-invite")).toBeVisible({ timeout: 20_000 });

  try {
    await device.setLocation(START);
    await asha.startTrip("Goa run");
    await openHome(app, screen);
    await asha.drive();
    // This phone drives too, 250 m behind.
    driving = setInterval(() => {
      const p = road.at(asha.driven() - 250);
      try {
        adb("emu", "geo", "fix", p.lng.toFixed(6), p.lat.toFixed(6));
      } catch {
        // One missed position is what a real phone does too.
      }
    }, 2_500);

    await step("join from the invite link", async () => {
      await device.openLink(`buds://join/${asha.code}`, { app: "com.buds.app" });
      const name = screen.getByTestId("deeplink-join-name");
      await sleep(3_000);
      if (await name.isVisible()) {
        await name.fill("Tester");
        await screen.getByTestId("deeplink-join-submit").tap();
      }
      await map();
      await expect(screen.getByTestId(`marker-${asha.id}`)).toBeVisible({ timeout: 30_000 });
    });
    await step("ready to go warns about a phone that may pause", async () => {
      await screen.getByTestId("room-ready").tap();
      await expect(screen.getByText("Their phone may pause Buds in a pocket")).toBeVisible();
      await screen.getByTestId("nav-back").tap();
      await map();
    });
    await step("faces", () => sleep(8_000));
    await step("choose cars and scooters", async () => {
      await screen.getByTestId("room-settings").tap();
      await screen.scrollUntilVisible(screen.getByTestId("settings-map-vehicles"));
      await screen.getByTestId("settings-map-vehicles").tap();
    });
    await step("cars on the map", async () => {
      await screen.getByTestId("nav-back").tap();
      await map();
      await sleep(6_000);
    });
    await step("ride along", async () => {
      await screen.getByTestId(`member-card-${asha.id}`).longPress();
      await screen.getByTestId("member-ride-along").tap();
      await expect(screen.getByTestId("ride-bar")).toBeVisible();
      await sleep(4_000);
    });
    await step("ride along, 30 seconds on video", async () => {
      const film = spawn("adb", ["shell", "screenrecord", "--time-limit", "30", "--bit-rate", "3000000", "/sdcard/ride.mp4"]);
      await new Promise((resolve) => film.on("exit", resolve));
      adb("pull", "/sdcard/ride.mp4", `${OUT}/ride-along.mp4`);
      // How smooth: frames drawn and how many came late.
      writeFileSync(`${OUT}/frames.txt`, adb("shell", "dumpsys", "gfxinfo", "com.buds.app"));
    });
    await step("back to the whole map", async () => {
      await screen.getByTestId("ride-bar").tap();
      await expect(screen.getByTestId("ride-bar")).toBeHidden();
    });
    await step("a friend sends SOS", async () => {
      await asha.sos(true);
      await expect(screen.getByText(/SOS — Asha needs help/)).toBeVisible({ timeout: 15_000 });
      await asha.sos(false);
      await expect(screen.getByText(/SOS — Asha needs help/)).toBeHidden({ timeout: 15_000 });
    });
    await step("no internet offers a text message", async () => {
      await device.setAirplaneMode(true);
      try {
        await expect(screen.getByText(/Text where I am/)).toBeVisible({ timeout: 150_000 });
      } finally {
        await device.setAirplaneMode(false);
      }
    });
    await step("back online by itself", async () => {
      await expect(screen.getByTestId("conn-banner")).toBeHidden({ timeout: 90_000 });
    });
    await step("trip ends, recap has a replay", async () => {
      await asha.endTrip();
      await expect(screen.getByTestId("trip-ended")).toBeVisible({ timeout: 30_000 });
      await screen.getByTestId("recap-replay").tap();
      await sleep(2_500);
    });
  } finally {
    if (driving) clearInterval(driving);
    await asha.stop();
  }
  if (failed.length > 0) throw new Error(`Failed: ${failed.join(", ")}`);
});
