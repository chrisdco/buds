import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Sentry from "@sentry/react-native";
import { create } from "zustand";

// Layout variants (docs/design-variants.md). Where two designs are both
// good, both ship: each person gets one (a stable 50/50 split when the
// experiment is A/B, else the default), and can switch where the variant
// has a visible control. A switch is remembered on this phone and wins
// over the assignment.
//
// The variant in use is tagged on crash and performance reports
// ("v.carsSheet: grouped"), which is all the privacy policy allows today.
// Counting which variant people pick needs product analytics: not built.

export const EXPERIMENTS = {
  /** Room sheet, expanded, in an event with cars: riders grouped by car, or one list. */
  carsSheet: { arms: ["grouped", "flat"], fallback: "grouped", ab: true },
  /** Map, in an event with cars: one marker per car (its driver), or everyone. */
  /** People on the map: their face, or the vehicle they travel in (docs/car-view.md). */
  mapPeople: { arms: ["faces", "vehicles"], fallback: "faces", ab: false },
  carsMap: { arms: ["perCar", "everyone"], fallback: "perCar", ab: false },
} as const;

export type ExperimentId = keyof typeof EXPERIMENTS;
export type Arm<E extends ExperimentId> = (typeof EXPERIMENTS)[E]["arms"][number];

const STORE_KEY = "buds.variants";

/** FNV-1a: a stable bucket for (user, experiment), same on every launch. */
function bucket(seed: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) % 100;
}

/** The arm someone gets without having chosen. */
export function assignedArm<E extends ExperimentId>(id: E, userId: string | null): Arm<E> {
  const exp = EXPERIMENTS[id];
  if (!exp.ab || !userId) return exp.fallback as Arm<E>;
  const i = Math.floor((bucket(`${id}:${userId}`) / 100) * exp.arms.length);
  return exp.arms[i] as Arm<E>;
}

interface VariantsState {
  chosen: Partial<Record<ExperimentId, string>>;
  load: () => Promise<void>;
  choose: <E extends ExperimentId>(id: E, arm: Arm<E>) => void;
}

export const useVariantsStore = create<VariantsState>((set, get) => ({
  chosen: {},
  load: async () => {
    try {
      const raw = await AsyncStorage.getItem(STORE_KEY);
      if (raw) set({ chosen: JSON.parse(raw) as VariantsState["chosen"] });
    } catch {
      // Unreadable: everyone falls back to their assignment.
    }
  },
  choose: (id, arm) => {
    const chosen = { ...get().chosen, [id]: arm };
    set({ chosen });
    void AsyncStorage.setItem(STORE_KEY, JSON.stringify(chosen)).catch(() => {});
  },
}));

/** The arm in effect: a choice made on this phone, else the assignment. */
export function resolveArm<E extends ExperimentId>(
  id: E,
  userId: string | null,
  chosen: Partial<Record<ExperimentId, string>>,
): Arm<E> {
  const pick = chosen[id];
  const arms = EXPERIMENTS[id].arms as readonly string[];
  return (pick && arms.includes(pick) ? pick : assignedArm(id, userId)) as Arm<E>;
}

const tagged = new Map<string, string>();

/** Hook: the arm for this person, tagged on reports the first time it's used. */
export function useVariant<E extends ExperimentId>(id: E, userId: string | null): Arm<E> {
  const chosen = useVariantsStore((s) => s.chosen);
  const arm = resolveArm(id, userId, chosen);
  if (tagged.get(id) !== arm) {
    tagged.set(id, arm);
    try {
      Sentry.setTag(`v.${id}`, arm);
    } catch {
      // Monitoring is optional.
    }
  }
  return arm;
}
