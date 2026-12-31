import type { CameraRef } from "@maplibre/maplibre-react-native";
import { useEffect, useRef, type RefObject } from "react";
import { useReducedMotion } from "react-native-reanimated";

import { haversineMeters } from "@/lib/geo";
import { useRouteStore } from "@/stores/routeStore";
import { useUiStore } from "@/stores/uiStore";
import type { MemberLive } from "@/types/contracts";

import { facing } from "./drive";
import { glideMs, JUMP_M, placeOnRoute } from "./glide";

// Ride along (docs/car-view.md): the map tilts and turns so you look down
// the road from behind one person, you or a bud. It moves with their fixes,
// in step with the marker's own glide. Drag the map to look around;
// re-center gets back behind them.

const PITCH = 55;
const ZOOM = 16.5;
/** Fast roads need to see further ahead. */
const FAST_ZOOM = 15.2;
const FAST_MS = 19;
const SLOW_MS = 16;
const ENTER_MS = 800;

export function useRideAlong(args: {
  cameraRef: RefObject<CameraRef | null>;
  member: MemberLive | undefined;
  cameraMode: "auto" | "manual";
  padTop: number;
  padBottom: number;
}): void {
  const { cameraRef, member, cameraMode, padTop, padBottom } = args;
  const reduceMotion = useReducedMotion();
  const last = useRef<{ id: string; atMs: number; lat: number; lng: number; bearing: number; fast: boolean; from: [number, number] } | null>(null);
  const pos = member?.pos;
  const id = member?.userId;

  useEffect(() => {
    if (!id || !pos || cameraMode !== "auto") {
      last.current = null;
      return;
    }
    const prev = last.current?.id === id ? last.current : null;
    const r = useRouteStore.getState().routes[id];
    const road = r && r.source !== "straightline" ? r.coords : undefined;
    const at = placeOnRoute(pos.lat, pos.lng, pos.accuracy, road);
    // Standing still, a phone's heading spins: keep looking the same way.
    // Measured from the last turn, not the last fix, so a crawl adds up.
    const moved = prev == null || haversineMeters(prev.from[1], prev.from[0], at[1], at[0]) > 5;
    const bearing = (moved ? facing(at, road, pos.heading) : null) ?? prev?.bearing ?? 0;
    const speed = pos.speed ?? 0;
    const fast = prev?.fast ? speed > SLOW_MS : speed > FAST_MS;
    const jump = prev != null && haversineMeters(prev.lat, prev.lng, at[1], at[0]) > JUMP_M;
    last.current = { id, atMs: pos.atMs, lat: at[1], lng: at[0], bearing, fast, from: moved ? at : prev.from };
    cameraRef.current?.easeTo({
      center: at,
      zoom: fast ? FAST_ZOOM : ZOOM,
      pitch: PITCH,
      bearing,
      padding: { top: padTop, bottom: padBottom, left: 0, right: 0 },
      duration: reduceMotion ? 0 : prev == null || jump || prev.atMs === pos.atMs ? ENTER_MS : glideMs(prev.atMs, pos.atMs),
      easing: prev == null || jump ? "ease" : "linear",
    });
  }, [id, pos, cameraMode, padTop, padBottom, cameraRef, reduceMotion]);

  // Off the trip, or nothing to follow any more.
  const gone = useUiStore((s) => s.rideWith != null) && (member == null || pos == null || member.arrivedAt != null);
  useEffect(() => {
    // Ended by itself: someone looking around keeps the map where it is.
    if (gone) useUiStore.setState({ rideWith: null });
  }, [gone]);
}
