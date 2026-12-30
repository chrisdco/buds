import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";

import { roomsRpc } from "@/services/rpc/rooms";

// The faces other people chose (migration 0025). Kept on the phone, so the
// server sends one again only when it changed: a check is a few bytes, a
// photo about 10 KB.

export interface BudFaceData {
  v: number;
  /** A drawn face's number, "initial", or "photo". */
  face: number | "initial" | "photo";
  /** data: address of the photo. */
  photo?: string;
}

const KEY = "buds.face.";
/** Ask again about the same person after this long. */
export const CHECK_EVERY_MS = 5 * 60_000;
/** Sooner after no answer. */
const RETRY_MS = 30_000;
/** Faces mount together: one request for all of them. */
const GATHER_MS = 60;
const MAX_PER_CALL = 40;

interface FacesState {
  faces: Record<string, BudFaceData>;
  /** A face is on screen: load it, and check for a newer one when due. */
  need: (id: string) => void;
  /** They say it changed: don't wait until a check is due. */
  changed: (id: string) => void;
  /** Back in the app: check everyone seen so far, when due. */
  recheck: () => void;
  reset: () => void;
}

/** Never trusted as is: a bad row must not break the map. */
export function readFace(row: { v?: unknown; face?: unknown; photo?: unknown }): BudFaceData | null {
  if (typeof row.v !== "number" || row.v <= 0 || typeof row.face !== "string") return null;
  if (row.face === "initial") return { v: row.v, face: "initial" };
  if (row.face === "photo") {
    return typeof row.photo === "string" && row.photo.startsWith("/9j/")
      ? { v: row.v, face: "photo", photo: `data:image/jpeg;base64,${row.photo}` }
      : null;
  }
  return /^\d{1,2}$/.test(row.face) ? { v: row.v, face: Number(row.face) } : null;
}

/** However often someone says so, ask at most this often. */
const CHANGED_GAP_MS = 5_000;
const nextCheck = new Map<string, number>();
const changedAt = new Map<string, number>();
const loaded = new Set<string>();
const wanted = new Set<string>();
let timer: ReturnType<typeof setTimeout> | null = null;
let run = 0;

export const useFacesStore = create<FacesState>()((set, get) => {
  const flush = async () => {
    timer = null;
    const mine = run;
    const ids = [...wanted].slice(0, MAX_PER_CALL);
    ids.forEach((id) => wanted.delete(id));
    if (wanted.size > 0) timer = setTimeout(() => void flush(), GATHER_MS);

    const cold = ids.filter((id) => !loaded.has(id));
    if (cold.length > 0) {
      const found: Record<string, BudFaceData> = {};
      try {
        for (const [key, raw] of await AsyncStorage.multiGet(cold.map((id) => KEY + id))) {
          if (raw) found[key.slice(KEY.length)] = JSON.parse(raw) as BudFaceData;
        }
      } catch {
        // Unreadable copy: the server sends it again.
      }
      if (mine !== run) return;
      cold.forEach((id) => loaded.add(id));
      if (Object.keys(found).length > 0) set({ faces: { ...found, ...get().faces } });
    }

    const res = await roomsRpc.getFaces(Object.fromEntries(ids.map((id) => [id, get().faces[id]?.v ?? 0])));
    if (mine !== run) return;
    if (!res.ok) {
      ids.forEach((id) => nextCheck.set(id, Date.now() + RETRY_MS));
      return;
    }
    if (res.faces.length === 0) return;
    const faces = { ...get().faces };
    for (const row of res.faces) {
      const face = readFace(row);
      if (face) {
        faces[row.id] = face;
        void AsyncStorage.setItem(KEY + row.id, JSON.stringify(face)).catch(() => {});
      } else {
        delete faces[row.id];
        void AsyncStorage.removeItem(KEY + row.id).catch(() => {});
      }
    }
    set({ faces });
  };

  return {
    faces: {},
    need: (id) => {
      if (Date.now() < (nextCheck.get(id) ?? 0)) return;
      nextCheck.set(id, Date.now() + CHECK_EVERY_MS);
      wanted.add(id);
      timer ??= setTimeout(() => void flush(), GATHER_MS);
    },
    changed: (id) => {
      const wait = (changedAt.get(id) ?? 0) + CHANGED_GAP_MS - Date.now();
      // One already waits: it will see the newest.
      if (wait > CHANGED_GAP_MS) return;
      changedAt.set(id, Date.now() + Math.max(0, wait));
      const mine = run;
      setTimeout(() => {
        if (mine !== run) return;
        nextCheck.delete(id);
        get().need(id);
      }, Math.max(0, wait));
    },
    recheck: () => [...nextCheck.keys()].forEach((id) => get().need(id)),
    reset: () => {
      run++;
      if (timer) clearTimeout(timer);
      timer = null;
      nextCheck.clear();
      changedAt.clear();
      loaded.clear();
      wanted.clear();
      set({ faces: {} });
    },
  };
});
