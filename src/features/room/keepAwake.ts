import { useIsFocused } from "expo-router";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { useEffect } from "react";

import { useSessionStore } from "@/stores/sessionStore";

const TAG = "buds-trip-map";

/**
 * Keeps the screen on while the trip map is in front of you: a phone in a
 * car mount shouldn't go dark halfway. Ends when you've arrived, or on any
 * other screen, so a phone left in Settings still sleeps.
 */
export function useTripKeepAwake(onTheWay: boolean): void {
  const wanted = useSessionStore((s) => s.tripPrefs.keepAwake);
  const focused = useIsFocused();
  const on = wanted && focused && onTheWay;
  useEffect(() => {
    if (!on) return;
    void activateKeepAwakeAsync(TAG).catch(() => {});
    return () => void deactivateKeepAwake(TAG).catch(() => {});
  }, [on]);
}
