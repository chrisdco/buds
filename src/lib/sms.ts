import { Linking, Platform } from "react-native";

import { clockTime, dayOf } from "@/lib/time";

// No internet, but often still one bar: a plain text message gets through
// where Buds can't. It opens the phone's own messages app with the words
// filled in; the person picks who and presses send.

export function positionText(p: { name: string; lat: number; lng: number; atMs: number; help?: boolean }, nowMs = Date.now()): string {
  const at = `https://maps.google.com/?q=${p.lat.toFixed(5)},${p.lng.toFixed(5)}`;
  const who = p.name.trim();
  const lead = p.help ? `I need help.${who ? ` It's ${who}.` : ""}` : `${who ? `It's ${who}. ` : ""}I have no internet.`;
  // Read later, by someone worried: an old place must not pass for today's.
  if (!(p.atMs > 0)) return `${lead} The last place I know I was: ${at}`;
  const day = dayOf(p.atMs) === dayOf(nowMs) ? "At" : `On ${dayOf(p.atMs)} at`;
  return `${lead} ${day} ${clockTime(p.atMs)} I was here: ${at}`;
}

export function smsUrl(body: string): string {
  return `sms:${Platform.OS === "ios" ? "&" : "?"}body=${encodeURIComponent(body)}`;
}

/** False when this phone has nothing to send texts with. */
export async function openSms(body: string): Promise<boolean> {
  try {
    await Linking.openURL(smsUrl(body));
    return true;
  } catch {
    return false;
  }
}
