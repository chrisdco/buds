import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Linking from "expo-linking";
import { AppState, Platform } from "react-native";

import { restartBackgroundUpdates } from "@/services/location/backgroundTask";
import { isPausedByBattery, requestBatteryOptimizationExemption } from "@/services/location/battery";
import { makerTip, takeGap } from "@/services/location/sharingGap";
import { useUiStore } from "@/stores/uiStore";

const ASKED_KEY = "buds.keepRunningAsked";

// Once per trip: people who can't or won't change it shouldn't be nagged.
const told = new Set<string>();

function phoneMaker(): string | null {
  const c = Platform.constants as { Manufacturer?: string; Brand?: string };
  return [c.Manufacturer, c.Brand].filter(Boolean).join(" ") || null;
}

/** One question, then Android's own, then the maker's extra switch if it has one. */
async function askToKeepRunning(title: string, body: string, paused: boolean, tip: string | null): Promise<void> {
  const ask = useUiStore.getState().requestConfirm;
  const fix = await ask({
    title,
    body,
    confirmLabel: "Keep Buds running",
    cancelLabel: "Not now",
    destructive: false,
  });
  if (!fix) return;
  if (paused) await requestBatteryOptimizationExemption();
  if (!tip) return;
  const open = await ask({
    title: "One more setting on this phone",
    body: `${tip} The names can differ a little on your phone.`,
    confirmLabel: "Open phone settings",
    cancelLabel: "Done",
    destructive: false,
  });
  if (open) void Linking.openSettings();
}

/**
 * Before anything goes wrong: once ever, while sharing, ask Android not to
 * pause Buds. The group's first trip is the one that decides if they trust it.
 */
export async function offerKeepRunning(): Promise<void> {
  if (Platform.OS !== "android" || AppState.currentState !== "active") return;
  if (!(await isPausedByBattery())) return;
  if ((await AsyncStorage.getItem(ASKED_KEY).catch(() => "1")) != null) return;
  // Something else is being asked: the next return to Buds tries again.
  if (useUiStore.getState().confirm != null) return;
  void AsyncStorage.setItem(ASKED_KEY, "1").catch(() => {});
  await askToKeepRunning(
    "Keep sharing with the screen off?",
    "Some phones pause apps to save battery, and your buds would lose you. Let Buds keep running during trips.",
    true,
    makerTip(phoneMaker()),
  );
}

/** Back in the room: if the phone went quiet while away, say so and fix it. True if it asked. */
export async function checkSharingGap(roomId: string): Promise<boolean> {
  if (Platform.OS !== "android") return false;
  const gap = await takeGap(roomId);
  if (gap == null) return false;
  await restartBackgroundUpdates().catch(() => {});
  if (told.has(roomId) || useUiStore.getState().confirm != null) return false;
  const paused = await isPausedByBattery();
  const tip = makerTip(phoneMaker());
  // Nothing to change on this phone: it was most likely lost signal.
  if (!paused && !tip) return false;
  told.add(roomId);
  void AsyncStorage.setItem(ASKED_KEY, "1").catch(() => {});
  await askToKeepRunning(
    `Your buds lost you for ${Math.round(gap / 60_000)} min`,
    "Your phone may have paused Buds to save battery. You can let it keep running during trips.",
    paused,
    tip,
  );
  return true;
}
