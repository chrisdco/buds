import { create } from "zustand";

import type { WatchPlaceKind } from "@/types/contracts";

// "Tell me when they arrive" (docs/product-plan.md, stage 2): one-time
// arrival alerts, held in memory only for as long as the room connection
// lives. Nothing here is persisted; the channel teardown resets it.

/** An alert I asked for: fires once when `targetUserId` reaches the place. */
export interface ArrivalWatch {
  id: string;
  targetUserId: string;
  lat: number;
  lng: number;
  place: WatchPlaceKind;
  /** asked: waiting for their answer; on: they said yes, watching. */
  status: "asked" | "on";
}

/** Someone asking me to share my arrival, waiting for my answer. */
export interface WatchAsk {
  id: string;
  fromUserId: string;
  place: WatchPlaceKind;
}

interface WatchState {
  /** My watches, one per person (asking again replaces the old one). */
  mine: Record<string, ArrivalWatch>;
  asks: WatchAsk[];
  add: (watch: ArrivalWatch) => void;
  approve: (targetUserId: string, id: string) => boolean;
  remove: (targetUserId: string, id?: string) => boolean;
  addAsk: (ask: WatchAsk) => void;
  takeAsk: () => WatchAsk | undefined;
  reset: () => void;
}

export const useWatchStore = create<WatchState>()((set, get) => ({
  mine: {},
  asks: [],
  add: (watch) => set((s) => ({ mine: { ...s.mine, [watch.targetUserId]: watch } })),
  approve: (targetUserId, id) => {
    const w = get().mine[targetUserId];
    if (!w || w.id !== id || w.status === "on") return false;
    set((s) => ({ mine: { ...s.mine, [targetUserId]: { ...w, status: "on" } } }));
    return true;
  },
  remove: (targetUserId, id) => {
    const w = get().mine[targetUserId];
    if (!w || (id != null && w.id !== id)) return false;
    set((s) => {
      const { [targetUserId]: _gone, ...rest } = s.mine;
      return { mine: rest };
    });
    return true;
  },
  // One pending ask per person: a repeat replaces the older one.
  addAsk: (ask) => set((s) => ({ asks: [...s.asks.filter((a) => a.fromUserId !== ask.fromUserId), ask] })),
  takeAsk: () => {
    const [first, ...rest] = get().asks;
    if (first) set({ asks: rest });
    return first;
  },
  reset: () => set({ mine: {}, asks: [] }),
}));
