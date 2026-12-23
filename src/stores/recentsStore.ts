import { create } from "zustand";

import {
  getRecentRooms,
  removeRecentRoom,
  type ActiveRoomRef,
} from "@/lib/activeRoom";
import { removeTrack } from "@/lib/tripTrack";
import { usePhotosStore } from "@/stores/photosStore";

// Recent-trips list, resident in memory: loaded once at startup (root
// layout) instead of per focus. Tab screens therefore paint rows on first
// commit — no empty-then-populated flash. Refreshes that change nothing
// don't notify (content compare), so focus refetches are visually free.
interface RecentsState {
  /** null = not loaded yet; renderers must show blank (not empty-state). */
  recents: ActiveRoomRef[] | null;
  refresh: () => Promise<void>;
  remove: (id: string) => Promise<void>;
}

// Content key, not just ids: a visit updates details (buds, destination,
// time) in place and the Trips/Profile rows must pick that up.
const keyOf = (rs: ActiveRoomRef[]): string => JSON.stringify(rs);

export const useRecentsStore = create<RecentsState>()((set, get) => ({
  recents: null,

  refresh: async () => {
    const recents = await getRecentRooms();
    const prev = get().recents;
    if (prev === null || keyOf(recents) !== keyOf(prev)) {
      set({ recents });
    }
  },

  remove: async (id: string) => {
    await removeRecentRoom(id);
    void removeTrack(id);
    void usePhotosStore.getState().forget(id);
    set({ recents: (get().recents ?? []).filter((r) => r.id !== id) });
  },
}));
