import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";

import { forgetTracks } from "@/lib/tripTrack";
import { useFacesStore } from "@/stores/facesStore";
import { usePhotosStore } from "@/stores/photosStore";
import { usePlacesStore } from "@/stores/placesStore";
import { usePlannedStore } from "@/stores/plannedStore";
import { useRecentsStore } from "@/stores/recentsStore";
import { useSessionStore } from "@/stores/sessionStore";

/** Kept: how the app looks says nothing about you. */
const KEEP = ["buds.theme"];

/**
 * "Delete everything", this phone's half: saved places, searches, planned
 * trips and their reminders, trip history, the paths you drove, trip
 * photos, faces, and your settings. Clears every `buds.` key rather than a list of them, so a new
 * one is covered the day it's added. Then a fresh identity.
 */
export async function wipePhone(): Promise<void> {
  await forgetTracks();
  await usePhotosStore.getState().wipe();
  await Notifications.cancelAllScheduledNotificationsAsync().catch(() => {});
  const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith("buds.") && !KEEP.includes(k));
  if (keys.length > 0) await AsyncStorage.multiRemove(keys);
  useFacesStore.getState().reset();
  // The lists on screen still hold the old rows; reload them as empty.
  await Promise.all([
    usePlacesStore.getState().refresh(),
    usePlannedStore.getState().refresh(),
    useRecentsStore.getState().refresh(),
  ]);
  // Last: it needs the network, and it writes the new device id.
  await useSessionStore.getState().wipeAllData(async () => {});
}
