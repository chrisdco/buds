import * as Linking from "expo-linking";
import { Platform } from "react-native";

import { isPausedByBattery, requestBatteryOptimizationExemption } from "@/services/location/battery";
import { makerTip, takeGap } from "@/services/location/sharingGap";
import { useUiStore } from "@/stores/uiStore";

// Once per trip: people who can't or won't change it shouldn't be nagged.
const told = new Set<string>();

function phoneMaker(): string | null {
  const c = Platform.constants as { Manufacturer?: string; Brand?: string };
  return [c.Manufacturer, c.Brand].filter(Boolean).join(" ") || null;
}

/** Back in the room: if the phone went quiet while away, say so and fix it. */
export async function checkSharingGap(roomId: string): Promise<void> {
  if (Platform.OS !== "android") return;
  const gap = await takeGap(roomId);
  if (gap == null || told.has(roomId) || useUiStore.getState().confirm != null) return;
  const paused = await isPausedByBattery();
  const tip = makerTip(phoneMaker());
  // Nothing to change on this phone: it was most likely lost signal.
  if (!paused && !tip) return;
  told.add(roomId);
  const ask = useUiStore.getState().requestConfirm;
  const fix = await ask({
    title: `Your buds lost you for ${Math.round(gap / 60_000)} min`,
    body: "Your phone may have paused Buds to save battery. You can let it keep running during trips.",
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
