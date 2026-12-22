import { AppState } from "react-native";

import type { LocalAlert } from "@/events/alertEngine";
import { alertCategory } from "@/events/notifyPrefs";
import { notifyAlert } from "@/services/notifications";
import { speakAlert } from "@/services/voice";
import { useSessionStore } from "@/stores/sessionStore";
import { useUiStore } from "@/stores/uiStore";

/**
 * News about the trip, the one way out: a toast while Buds is on screen, a
 * phone notification otherwise, and the voice if it's on. The Settings
 * switches decide what notifies and what is spoken; toasts always show.
 * `toast` is a shorter version for the screen, where the map has the rest.
 */
export function announce(alert: LocalAlert, toast: LocalAlert = alert): void {
  const category = alertCategory(alert.id);
  const wanted = category === "other" || useSessionStore.getState().notifyPrefs[category] !== false;
  if (AppState.currentState === "active") useUiStore.getState().pushAlerts([toast]);
  else if (wanted) void notifyAlert(alert);
  if (wanted) speakAlert(alert);
}
