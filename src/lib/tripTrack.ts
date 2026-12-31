import AsyncStorage from "@react-native-async-storage/async-storage";

import { haversineMeters } from "@/lib/geo";

// Your own path on a trip, for the recap card (docs/product-plan.md,
// stage 2). Device-local and yours only: other people's paths are never
// kept. Thinned as it goes (a point every ~40 m, the most crowded one dropped when full),
// so a long drive stays a few KB.

const KEY = "buds.tripTracks";
/** Paths kept: the latest trips. Older ones stay in All trips without a map. */
const MAX_TRACKS = 20;
const MAX_POINTS = 400;
const MIN_GAP_M = 40;
const SAVE_DEBOUNCE_MS = 30_000;

export interface TripTrack {
  /** [lat, lng] pairs, oldest first. */
  pts: [number, number][];
  /**
   * Distance travelled, summed point to point at the 40 m spacing (before
   * any later thinning): standing still with GPS wobble adds nothing.
   */
  distM: number;
  firstMs: number;
  lastMs: number;
}

/** Pure: folds one fix into a track. */
export function appendFix(track: TripTrack | null, lat: number, lng: number, atMs: number): TripTrack {
  if (!track) return { pts: [[lat, lng]], distM: 0, firstMs: atMs, lastMs: atMs };
  const last = track.pts[track.pts.length - 1];
  const gap = last ? haversineMeters(last[0], last[1], lat, lng) : 0;
  if (gap < MIN_GAP_M) return { ...track, lastMs: atMs };
  const pts: [number, number][] = [...track.pts, [lat, lng]];
  if (pts.length > MAX_POINTS) {
    // Drop the one point with the shortest way through it, never the first
    // or the newest, so the whole way stays evenly drawn.
    let drop = 1;
    let least = Infinity;
    let before = haversineMeters(...pts[0], ...pts[1]);
    for (let i = 1; i < pts.length - 1; i++) {
      const after = haversineMeters(...pts[i], ...pts[i + 1]);
      if (before + after < least) {
        least = before + after;
        drop = i;
      }
      before = after;
    }
    pts.splice(drop, 1);
  }
  return { pts, distM: track.distM + gap, firstMs: track.firstMs, lastMs: atMs };
}

let cache: Record<string, TripTrack> | null = null;
let loading: Promise<Record<string, TripTrack>> | null = null;
let saveTimer: ReturnType<typeof setTimeout> | null = null;

async function load(): Promise<Record<string, TripTrack>> {
  if (cache) return cache;
  loading ??= (async () => {
    try {
      const raw = await AsyncStorage.getItem(KEY);
      cache = raw ? (JSON.parse(raw) as Record<string, TripTrack>) : {};
    } catch {
      cache = {};
    }
    return cache;
  })();
  return loading;
}

function scheduleSave(): void {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    void flushTracks();
  }, SAVE_DEBOUNCE_MS);
}

/** Writes pending points now (trip end, app going to the background). */
export async function flushTracks(): Promise<void> {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  // Fixes recorded before this call are queued on the same load: awaiting
  // it lets them land first, so a flush at trip end keeps the last points.
  if (!cache && !loading) return;
  const tracks = await load();
  // Newest MAX_TRACKS only.
  const kept = Object.entries(tracks)
    .sort((a, b) => b[1].lastMs - a[1].lastMs)
    .slice(0, MAX_TRACKS);
  cache = Object.fromEntries(kept);
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(cache));
  } catch {
    // The recap is a nicety.
  }
}

/** Drops every path, in memory too, so a pending save can't write them back. */
export async function forgetTracks(): Promise<void> {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = null;
  cache = {};
  loading = null;
  await AsyncStorage.removeItem(KEY);
}

/** Records one accepted fix of mine for this room. Fire-and-forget. */
export function recordTrackFix(roomId: string, lat: number, lng: number, atMs: number): void {
  void load().then((tracks) => {
    const prev = tracks[roomId];
    const next = appendFix(prev ?? null, lat, lng, atMs);
    tracks[roomId] = next;
    // Parked: nothing new to write.
    if (next.pts !== prev?.pts) scheduleSave();
  });
}

export async function getTrack(roomId: string): Promise<TripTrack | null> {
  return (await load())[roomId] ?? null;
}

export async function removeTrack(roomId: string): Promise<void> {
  const tracks = await load();
  if (!(roomId in tracks)) return;
  delete tracks[roomId];
  await flushTracks();
}

/** Test seam: forget the in-memory copy. */
export function resetTrackCacheForTests(): void {
  cache = null;
  loading = null;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = null;
}
