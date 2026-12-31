import { OfflineManager } from "@maplibre/maplibre-react-native";

import { useRouteMapStore } from "@/stores/routeMapStore";

// Offline trip pack: caches map tiles around the active destination so the
// map keeps rendering through dead zones (GPS + realtime still need their own
// signal — this covers tiles only). One small pack per trip, replaced when
// the destination moves, deleted on room teardown.
//
// Boundaries (deliberately conservative — tile hosts are free, not infinite):
// ~6.5km box around the place (docs/data-use.md), zooms 10-16, single pack. Never throws: offline is best-effort,
// the live map must work identically without it.

const MAP_STYLE_URL = "https://tiles.openfreemap.org/styles/dark";
const HALF_SPAN_DEG = 0.03;
const MIN_ZOOM = 10;
const MAX_ZOOM = 16;
const TRIP_MARKER = "buds-trip";
const ROUTE_MARKER = "buds-route";

let activePackId: string | null = null;
let activeKey: string | null = null;

function regionKey(lat: number, lng: number): string {
  return `${Math.round(lat * 50) / 50},${Math.round(lng * 50) / 50}`;
}

async function deleteStaleTripPacks(marker: string = TRIP_MARKER): Promise<void> {
  try {
    const packs = await OfflineManager.getPacks();
    if (!Array.isArray(packs)) return;
    for (const pack of packs) {
      try {
        const meta = (pack as { metadata?: unknown }).metadata;
        const packMarker =
          meta != null && typeof meta === "object"
            ? (meta as Record<string, unknown>).budsPack
            : undefined;
        if (packMarker === marker && pack.id !== activePackId) {
          await OfflineManager.deletePack(pack.id);
        }
      } catch {
        // One bad pack must not block the rest.
      }
    }
  } catch {
    // Offline storage unavailable (private mode, full disk) — live map only.
  }
}

/** Cache tiles around a destination; no-op when unchanged. Never throws. */
export async function ensureTripPack(lat: number, lng: number): Promise<void> {
  try {
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
    const key = regionKey(lat, lng);
    if (key === activeKey) return;
    if (activePackId) {
      try {
        await OfflineManager.deletePack(activePackId);
      } catch {
        // Stale pack lingers; the sweep below still bounds growth to ~1.
      }
      activePackId = null;
    }
    await deleteStaleTripPacks();
    const pack = await OfflineManager.createPack(
      {
        mapStyle: MAP_STYLE_URL,
        // Flat [west, south, east, north] per the LngLatBounds type.
        bounds: [lng - HALF_SPAN_DEG, lat - HALF_SPAN_DEG, lng + HALF_SPAN_DEG, lat + HALF_SPAN_DEG],
        minZoom: MIN_ZOOM,
        maxZoom: MAX_ZOOM,
        metadata: { budsPack: TRIP_MARKER },
      },
      () => {},
      () => {},
    );
    activePackId = pack?.id ?? null;
    activeKey = key;
  } catch {
    // Best-effort only.
  }
}

/**
 * Drop the trip pack (room teardown). Also sweeps packs left by an earlier
 * app run (the id above only lives in memory), so a trip's tiles never
 * outlive it. Never throws.
 */
export async function clearTripPack(): Promise<void> {
  activeKey = null;
  activePackId = null;
  routeRun++;
  routeDone = null;
  useRouteMapStore.getState().clear();
  await deleteStaleTripPacks();
  await deleteStaleTripPacks(ROUTE_MARKER);
}

// ---- The whole route ------------------------------------------------------
// Asked for by the person (it costs data): small boxes along the road, since
// one box around a long route would be mostly places nobody drives through.

type Box = [west: number, south: number, east: number, north: number];

/** A box closes once it's this tall or wide (~9 km). */
const BOX_DEG = 0.08;
/** Room for a wrong turn on each side (~1 km). */
const PAD_DEG = 0.01;
const ROUTE_MIN_ZOOM = 9;
/** The tiles stop at 14; long routes stop at 13, a quarter of the size. */
const ROUTE_MAX_ZOOM = 14;
const LONG_ROUTE_BOXES = 14;
/** Free tile hosts and phones both have limits: ~400 km of road. */
const MAX_BOXES = 50;
/** Measured on the box around a destination: 1.6 MB, 30-odd tiles (docs/data-use.md). */
const KB_PER_TILE = 50;
/** Letters and icons, fetched with the first box (docs/data-use.md). */
const STYLE_MB = 2;
/** No progress for this long: give up on the box, and stop it. */
const BOX_STALL_MS = 90_000;

/** Pure: boxes along a [lng, lat] line, in travel order. */
export function routeBoxes(coords: [number, number][]): Box[] {
  const out: Box[] = [];
  let cur: Box | null = null;
  const close = () => {
    if (cur) out.push([cur[0] - PAD_DEG, cur[1] - PAD_DEG, cur[2] + PAD_DEG, cur[3] + PAD_DEG]);
  };
  let prev: [number, number] | null = null;
  const add = (lng: number, lat: number) => {
    const next: Box = cur
      ? [Math.min(cur[0], lng), Math.min(cur[1], lat), Math.max(cur[2], lng), Math.max(cur[3], lat)]
      : [lng, lat, lng, lat];
    if (cur && (next[2] - next[0] > BOX_DEG || next[3] - next[1] > BOX_DEG)) {
      close();
      // Start from the last point, so the road between two boxes is covered.
      const [pl, pa] = prev!;
      cur = [Math.min(pl, lng), Math.min(pa, lat), Math.max(pl, lng), Math.max(pa, lat)];
    } else cur = next;
    prev = [lng, lat];
  };
  for (const [lng, lat] of coords) {
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue;
    // Straight highway: far-apart points still make small boxes.
    const from: [number, number] = prev ?? [lng, lat];
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(lng - from[0]), Math.abs(lat - from[1])) / (BOX_DEG / 2)));
    for (let i = 1; i <= steps; i++) add(from[0] + ((lng - from[0]) * i) / steps, from[1] + ((lat - from[1]) * i) / steps);
  }
  close();
  return out;
}

function tilesIn(box: Box, zoom: number): number {
  const n = 2 ** zoom;
  const x = (lng: number) => Math.floor(((lng + 180) / 360) * n);
  const y = (lat: number) => {
    const r = (lat * Math.PI) / 180;
    return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n);
  };
  return (x(box[2]) - x(box[0]) + 1) * (y(box[1]) - y(box[3]) + 1);
}

export interface RouteMapPlan {
  boxes: Box[];
  maxZoom: number;
  /** A rough size to say before starting. */
  mb: number;
  /** The route is longer than we save: this covers the start of it. */
  partial: boolean;
}

export function planRouteMap(coords: [number, number][]): RouteMapPlan {
  const all = routeBoxes(coords);
  const boxes = all.slice(0, MAX_BOXES);
  const maxZoom = boxes.length > LONG_ROUTE_BOXES ? ROUTE_MAX_ZOOM - 1 : ROUTE_MAX_ZOOM;
  let tiles = 0;
  for (const b of boxes) for (let z = ROUTE_MIN_ZOOM; z <= maxZoom; z++) tiles += tilesIn(b, z);
  return { boxes, maxZoom, mb: STYLE_MB + Math.max(1, Math.round((tiles * KB_PER_TILE) / 1024)), partial: all.length > boxes.length };
}

let routeRun = 0;
/** Boxes of this plan already on the phone, so a retry only fetches the rest. */
let routeDone: { plan: RouteMapPlan; boxes: number } | null = null;

/**
 * Downloads the plan box by box; replaces an earlier route, or carries on
 * with the same one where it stopped. Resolves true
 * only when every box finished: half a map must not say "saved".
 */
export async function saveRouteMap(plan: RouteMapPlan, onProgress: (done: number, total: number) => void): Promise<boolean> {
  const run = ++routeRun;
  try {
    if (routeDone?.plan !== plan) {
      routeDone = { plan, boxes: 0 };
      await deleteStaleTripPacks(ROUTE_MARKER);
    }
    for (let i = routeDone.boxes; i < plan.boxes.length; i++) {
      if (run !== routeRun) return false;
      onProgress(i, plan.boxes.length);
      const ok = await downloadBox(plan.boxes[i], plan.maxZoom);
      if (run !== routeRun) {
        // Left the trip mid-download: the sweep may have missed this one. (Not
        // when another route took over: the sweep would take its boxes too.)
        if (routeDone == null) await deleteStaleTripPacks(ROUTE_MARKER);
        return false;
      }
      if (!ok) return false;
      routeDone = { plan, boxes: i + 1 };
    }
    onProgress(plan.boxes.length, plan.boxes.length);
    return true;
  } catch {
    return false;
  }
}

function downloadBox(bounds: Box, maxZoom: number): Promise<boolean> {
  return new Promise((resolve) => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    let result: boolean | null = null;
    let packId: string | null = null;
    let best = 0;
    // MapLibre keeps downloading a pack nobody waits for: delete it, or
    // "didn't finish" would go on using someone's data.
    const drop = () => (packId ? OfflineManager.deletePack(packId).catch(() => {}) : Promise.resolve());
    const finish = (ok: boolean) => {
      if (result != null) return;
      result = ok;
      if (timer) clearTimeout(timer);
      if (ok) resolve(true);
      else void drop().then(() => resolve(false));
    };
    const wait = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => finish(false), BOX_STALL_MS);
    };
    wait();
    // An error on one tile is retried by MapLibre itself; the timeout decides.
    OfflineManager.createPack(
      { mapStyle: MAP_STYLE_URL, bounds, minZoom: ROUTE_MIN_ZOOM, maxZoom, metadata: { budsPack: ROUTE_MARKER } },
      (_pack, status) => {
        if (result != null) return;
        if (status.state === "complete" || status.percentage >= 100) return finish(true);
        // A slow connection that still moves is fine.
        if (status.percentage > best) {
          best = status.percentage;
          wait();
        }
      },
      () => {},
    ).then(
      (pack) => {
        packId = pack.id;
        // Gave up before the phone had even made it.
        if (result === false) void drop();
      },
      () => finish(false),
    );
  });
}

// MapLibre's browse cache (tiles seen while panning, separate from the trip
// pack) defaults to 50 MB. 25 MB still holds a city's worth of tiles.
const AMBIENT_CACHE_BYTES = 25 * 1024 * 1024;
let cacheConfigured = false;

/** Cap the browse cache once per launch. Never throws. */
export async function configureMapCache(): Promise<void> {
  if (cacheConfigured) return;
  cacheConfigured = true;
  try {
    await OfflineManager.setMaximumAmbientCacheSize(AMBIENT_CACHE_BYTES);
  } catch {
    // Default cap stays.
  }
}
