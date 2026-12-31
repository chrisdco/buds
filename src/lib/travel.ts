import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";

// How you're travelling. It picks the road service's profile (your minutes),
// the vehicle you are on the map, and what Google Maps opens with. Shared
// with the trip through presence, never stored on the server.

export type Travel = "car" | "two" | "walk";
export type RouteProfile = "drive" | "walk";

export const TRAVELS: readonly Travel[] = ["car", "two", "walk"];
export const TRAVEL_LABEL: Record<Travel, string> = { car: "Car", two: "Two-wheeler", walk: "On foot" };

export function isTravel(v: unknown): v is Travel {
  return v === "car" || v === "two" || v === "walk";
}

/** No road service we use knows two-wheelers: they get the car's roads and minutes. */
export function profileFor(go: Travel | undefined): RouteProfile {
  return go === "walk" ? "walk" : "drive";
}

const KEY = "buds.travel";

interface TravelState {
  /** What you usually drive: kept for the next trip. */
  vehicle: "car" | "two";
  /** Walking is about this trip only, or next week's drive would say "walking". */
  walkRoom: string | null;
  load: () => Promise<void>;
  choose: (go: Travel, roomId: string) => void;
}

export const useTravelStore = create<TravelState>()((set, get) => ({
  vehicle: "car",
  walkRoom: null,
  load: async () => {
    try {
      const v = JSON.parse((await AsyncStorage.getItem(KEY)) ?? "null") as Partial<TravelState> | null;
      if (v) set({ vehicle: v.vehicle === "two" ? "two" : "car", walkRoom: typeof v.walkRoom === "string" ? v.walkRoom : null });
    } catch {
      // Unreadable: a car, like before.
    }
  },
  choose: (go, roomId) => {
    set(go === "walk" ? { walkRoom: roomId } : { vehicle: go, walkRoom: null });
    const { vehicle, walkRoom } = get();
    void AsyncStorage.setItem(KEY, JSON.stringify({ vehicle, walkRoom })).catch(() => {});
  },
}));

export function travelIn(state: Pick<TravelState, "vehicle" | "walkRoom">, roomId: string | null | undefined): Travel {
  return roomId != null && state.walkRoom === roomId ? "walk" : state.vehicle;
}

export function myTravel(roomId: string | null | undefined): Travel {
  return travelIn(useTravelStore.getState(), roomId);
}
