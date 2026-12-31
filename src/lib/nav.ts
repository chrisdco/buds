import { Linking, Platform } from "react-native";

import type { Travel } from "@/lib/travel";

// Google Maps knows two-wheelers, which our own road service does not.
const ANDROID_MODE: Record<Travel, string> = { car: "d", two: "l", walk: "w" };

// Secondary handoff: in-app guidance (features/guidance) is what every
// "Navigate" starts; this opens Google/Apple Maps for voice guidance, from
// the guidance banner's "Maps" button.
export async function openExternalNavigation(lat: number, lng: number, go: Travel = "car"): Promise<void> {
  const webUrl = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}${go === "walk" ? "&travelmode=walking" : ""}`;
  const nativeUrl =
    Platform.OS === "android"
      ? `google.navigation:q=${lat},${lng}&mode=${ANDROID_MODE[go]}`
      : `maps://app?daddr=${lat},${lng}${go === "walk" ? "&dirflg=w" : ""}`;
  try {
    await Linking.openURL(nativeUrl);
  } catch {
    await Linking.openURL(webUrl);
  }
}
