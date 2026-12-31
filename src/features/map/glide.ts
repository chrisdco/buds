import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "react-native-reanimated";

import { haversineMeters, nearestOnPolyline } from "@/lib/geo";

import { facing, pathBetween, pointOn, turnToward } from "./drive";

export type LngLat = [number, number];

/** A fix this close to the member's own route is drawn on it (GPS drift off the road). */
export const SNAP_M = 25;
/** Fixes worse than this are too vague to place on a specific road. */
const SNAP_MAX_ACCURACY_M = 40;
/** Farther than this between fixes is a jump (reconnect, teleport): no glide. */
export const JUMP_M = 1_000;
const MIN_GLIDE_MS = 300;
const MAX_GLIDE_MS = 3_000;
/** Of the turn still to make, per frame: a corner takes about a third of a second. */
const TURN_SHARE = 0.25;
/** ~30 fps is smooth for a marker and halves the work of 60. */
const FRAME_MS = 33;

/**
 * Where to draw a fix: on the member's route when it's within SNAP_M of it
 * and accurate enough, otherwise where it was reported.
 */
export function placeOnRoute(
  lat: number,
  lng: number,
  accuracyM: number | undefined,
  route: LngLat[] | undefined,
): LngLat {
  if (!route || route.length < 2) return [lng, lat];
  if (accuracyM != null && accuracyM > SNAP_MAX_ACCURACY_M) return [lng, lat];
  const near = nearestOnPolyline(lat, lng, route);
  return near && near.distM <= SNAP_M ? [near.lng, near.lat] : [lng, lat];
}

/** Glide length for the gap between two fixes: about one update interval. */
export function glideMs(prevAtMs: number | null, atMs: number): number {
  if (prevAtMs == null) return 0;
  return Math.min(MAX_GLIDE_MS, Math.max(MIN_GLIDE_MS, atMs - prevAtMs));
}

/**
 * The position to draw for a moving member: glides from where the marker is
 * now to each new fix at constant speed over roughly the time between fixes
 * (Uber-style): it arrives about when the next fix lands, so a steadily
 * moving member never visibly stops or hops. Along their road when they're on
 * it, so corners are driven, not cut. Jumps and
 * reduced-motion users get the new position straight away.
 *
 * `still`: the map is covered by another page, so nothing glides (battery).
 * `bearing` is the way they face, for a vehicle; 0 until anything says so.
 */
export function useGlidingPosition(
  target: LngLat,
  atMs: number,
  route?: LngLat[],
  heading?: number,
  still = false,
): { lngLat: LngLat; bearing: number } {
  const reduceMotion = useReducedMotion();
  const [shown, setShown] = useState(() => ({ lngLat: target, bearing: facing(target, route, heading) ?? 0 }));
  const shownRef = useRef<LngLat>(target);
  const faces = useRef(shown.bearing);
  // The road and the phone's heading as they are when a fix lands; a new
  // route object by itself doesn't restart the glide.
  const latest = useRef({ route, heading });
  useEffect(() => {
    latest.current = { route, heading };
  });
  const lastAt = useRef<number | null>(null);
  const [lng, lat] = target;

  useEffect(() => {
    const to: LngLat = [lng, lat];
    const from = shownRef.current;
    const duration = glideMs(lastAt.current, atMs);
    lastAt.current = atMs;
    const { route: road, heading: phone } = latest.current;
    const set = (p: LngLat, bearing: number | null, share: number) => {
      shownRef.current = p;
      if (bearing != null) faces.current = turnToward(faces.current, bearing, share);
      setShown({ lngLat: p, bearing: faces.current });
    };
    if (
      reduceMotion ||
      still ||
      duration === 0 ||
      haversineMeters(from[1], from[0], lat, lng) > JUMP_M ||
      (from[0] === lng && from[1] === lat)
    ) {
      set(to, facing(to, road, phone), 1);
      return;
    }
    const path = pathBetween(from, to, road);
    const start = Date.now();
    let lastFrame = 0;
    let raf = 0;
    const step = () => {
      const now = Date.now();
      const t = (now - start) / duration;
      if (t >= 1) {
        set(to, pointOn(path, 1).bearing, 1);
        return;
      }
      if (now - lastFrame >= FRAME_MS) {
        lastFrame = now;
        const p = pointOn(path, t);
        set(p.at, p.bearing, TURN_SHARE);
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [lng, lat, atMs, reduceMotion, still]);

  return shown;
}
