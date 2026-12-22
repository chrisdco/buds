import * as Speech from "expo-speech";

import type { LocalAlert } from "@/events/alertEngine";
import { useSessionStore } from "@/stores/sessionStore";

// Spoken alerts: "Asha is falling behind" out loud, so a driver doesn't have
// to look. Off until turned on in Settings. Only news about the trip goes
// through here (services/announce.ts), never the app's own "Status cleared".

/** What the voice says: the title, without symbols a voice reads out badly. */
export function spokenText(alert: Pick<LocalAlert, "title">): string {
  return alert.title
    .replace(/\p{Extended_Pictographic}|\uFE0F|\u200D/gu, "")
    .replace(/\s*—\s*/g, ". ")
    .replace(/\s*·\s*/g, ", ")
    .replace(/\s+/g, " ")
    .trim();
}

export function speakAlert(alert: LocalAlert): void {
  if (!useSessionStore.getState().tripPrefs.voice) return;
  const text = spokenText(alert);
  if (!text) return;
  // An SOS doesn't wait behind "Rohan arrived".
  if (alert.id.startsWith("sos-")) void Speech.stop().catch(() => {});
  try {
    Speech.speak(text);
  } catch {
    // No voice installed on the phone: the alert still shows.
  }
}

/** The Settings switch answers in the voice you'll hear. */
export function speakSample(): void {
  speakAlert({ id: "voice-sample", severity: "info", title: "Spoken alerts are on" });
}

export function stopSpeaking(): void {
  void Speech.stop().catch(() => {});
}
