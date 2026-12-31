import { create } from "zustand";

import type { RouteMapPlan } from "@/services/map/offlinePacks";

// The saved map of the whole route. Kept outside the screen, so opening
// another page mid-trip doesn't forget it (and download it all again).

export interface RouteMapSave {
  /** Which trip and place it leads to: a new destination is a new map. */
  key: string;
  state: "saving" | "saved" | "failed";
  done: number;
  total: number;
  /** Kept for a retry, which carries on with the boxes still missing. */
  plan: RouteMapPlan;
}

interface RouteMapState {
  save: RouteMapSave | null;
  begin: (key: string, plan: RouteMapPlan) => void;
  /** Ignored when the trip was left, or another route took over. */
  update: (plan: RouteMapPlan, change: Partial<Pick<RouteMapSave, "state" | "done">>) => void;
  clear: () => void;
}

export const useRouteMapStore = create<RouteMapState>()((set, get) => ({
  save: null,
  begin: (key, plan) => set({ save: { key, state: "saving", done: 0, total: plan.boxes.length, plan } }),
  update: (plan, change) => {
    const save = get().save;
    if (save?.plan === plan) set({ save: { ...save, ...change } });
  },
  clear: () => set({ save: null }),
}));
