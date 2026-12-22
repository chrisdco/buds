import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";

import { flushTracks, getTrack, recordTrackFix } from "@/lib/tripTrack";
import { wipePhone } from "@/lib/wipePhone";
import { usePlacesStore } from "@/stores/placesStore";
import { useSessionStore } from "@/stores/sessionStore";

jest.mock("expo-notifications", () => ({
  cancelAllScheduledNotificationsAsync: jest.fn(async () => {}),
  setNotificationHandler: () => {},
}));
jest.mock("@/lib/supabaseClient", () => ({
  supabase: {
    auth: {
      signOut: async () => ({ error: null }),
      signInAnonymously: async () => ({ data: { session: { user: { id: "new" } } }, error: null }),
    },
  },
}));

it("leaves nothing about you on the phone", async () => {
  await usePlacesStore.getState().save("home", { name: "Home St", address: "1", lat: 1, lng: 2, atMs: 1 } as never);
  await AsyncStorage.setItem("buds.recentPlaces", JSON.stringify([{ name: "Cafe" }]));
  await AsyncStorage.setItem("buds.plannedTrips", JSON.stringify([{ id: "p" }]));
  await AsyncStorage.setItem("buds.recentRooms", JSON.stringify([{ id: "r" }]));
  await AsyncStorage.setItem("buds.addedNextYear", "x");
  await AsyncStorage.setItem("buds.theme", "light");
  await AsyncStorage.setItem("someoneElse", "kept");
  useSessionStore.setState({ displayName: "Asha", focusShowsMe: false });
  recordTrackFix("r", 1, 2, 1);
  await flushTracks();
  recordTrackFix("r", 3, 4, 2); // still waiting to be saved

  await wipePhone();
  await flushTracks();

  const left = [...(await AsyncStorage.getAllKeys())].sort();
  expect(left.filter((k) => k !== "buds.tripTracks")).toEqual(["buds.deviceId", "buds.theme", "someoneElse"]);
  expect(await getTrack("r")).toBeNull();
  expect(usePlacesStore.getState().saved).toEqual({ home: null, work: null });
  expect(useSessionStore.getState()).toMatchObject({ displayName: "", userId: "new", focusShowsMe: true });
  expect(Notifications.cancelAllScheduledNotificationsAsync).toHaveBeenCalled();
});
