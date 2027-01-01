import { bearingDeg, haversineMeters, nearestOnPolyline } from "@/lib/geo";

import { JUMP_M, SNAP_M, type LngLat } from "./glide";

// How a vehicle moves between two fixes (docs/car-view.md): along its own
// road and round the corners, nose first. Pure, so it can be tested without
// a map. Only ever between two real positions: Buds never guesses ahead.

/** Along the road at most this much longer than straight across; more is a wrong match. */
const MAX_DETOUR = 2.5;
/** Shorter moves than this are GPS wobble: keep facing the same way. */
const MIN_TURN_M = 3;

/** Index of the segment nearest a point, and the point on it. */
function locate(route: LngLat[], p: LngLat): { seg: number; at: LngLat; distM: number } | null {
  let best: { seg: number; at: LngLat; distM: number } | null = null;
  for (let i = 0; i + 1 < route.length; i++) {
    const n = nearestOnPolyline(p[1], p[0], [route[i], route[i + 1]]);
    if (n && (!best || n.distM < best.distM)) best = { seg: i, at: [n.lng, n.lat], distM: n.distM };
  }
  return best;
}

const dist = (a: LngLat, b: LngLat) => haversineMeters(a[1], a[0], b[1], b[0]);
const lengthOf = (path: LngLat[]) => path.reduce((sum, p, i) => (i === 0 ? 0 : sum + dist(path[i - 1], p)), 0);

/** The way from one drawn position to the next: by road when both are on it, else straight. */
export function pathBetween(from: LngLat, to: LngLat, route: LngLat[] | undefined): LngLat[] {
  const straight = [from, to];
  if (!route || route.length < 2 || dist(from, to) > JUMP_M) return straight;
  const a = locate(route, from);
  const b = locate(route, to);
  if (!a || !b || a.distM > SNAP_M || b.distM > SNAP_M || b.seg < a.seg) return straight;
  if (a.seg === b.seg) return straight;
  const path: LngLat[] = [from, ...route.slice(a.seg + 1, b.seg + 1), to];
  return lengthOf(path) > dist(from, to) * MAX_DETOUR + SNAP_M ? straight : path;
}

/** Where you are after a share (0..1) of a path, and which way it runs there. */
export function pointOn(path: LngLat[], t: number): { at: LngLat; bearing: number | null } {
  const total = lengthOf(path);
  if (path.length < 2 || total === 0) return { at: path[path.length - 1], bearing: null };
  let left = Math.min(1, Math.max(0, t)) * total;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    const d = dist(a, b);
    if (d === 0) continue;
    if (left <= d || i === path.length - 1) {
      const k = Math.min(1, left / d);
      return {
        at: [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k],
        bearing: total < MIN_TURN_M ? null : bearingDeg(a[1], a[0], b[1], b[0]),
      };
    }
    left -= d;
  }
  return { at: path[path.length - 1], bearing: null };
}

/** Turn part of the way, the short way round, so corners look driven and not snapped. */
export function turnToward(from: number, to: number, share: number): number {
  const diff = ((to - from + 540) % 360) - 180;
  return (from + diff * share + 360) % 360;
}

/** Which way someone faces before they've moved on screen: their road, else their phone. */
export function facing(at: LngLat, route: LngLat[] | undefined, heading: number | undefined): number | null {
  if (route && route.length >= 2) {
    const near = locate(route, at);
    if (near && near.distM <= SNAP_M) {
      // At the very end of a segment look down the next one.
      let i = near.seg;
      while (i + 2 < route.length && dist(near.at, route[i + 1]) < 1) i++;
      if (dist(route[i], route[i + 1]) > 0) return bearingDeg(route[i][1], route[i][0], route[i + 1][1], route[i + 1][0]);
    }
  }
  return heading != null && Number.isFinite(heading) ? heading : null;
}
