import { haversineMeters } from "@/lib/geo";
import { DEFAULT_ARRIVAL_RADIUS_M, type ClientSnapshot, type EffectiveDest, type ModeStrategy } from "@/modes/types";
import type { MemberLive, RoomRow } from "@/types/contracts";

// Regroup pins (docs/next-features.md §2, migration 0018): a temporary stop
// in front of the destination. While one is set, every traveler who hasn't
// arrived routes to it, and Navigate hands it to Google Maps. Arrival is
// still about the real destination: the stop only borrows the radius, for
// an "At the stop" mark computed on each phone.

export interface RoomStop {
  label: string;
  lat: number;
  lng: number;
  /** Who set it (host or Convoy leader). */
  by: string | null;
  atMs: number;
}

/** The room's active stop, or null for none or a malformed one. */
export function parseStop(raw: unknown): RoomStop | null {
  if (raw == null || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const lat = Number(r.lat);
  const lng = Number(r.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  const atMs = typeof r.at === "string" ? Date.parse(r.at) : NaN;
  return {
    label: typeof r.label === "string" && r.label.trim() ? r.label.trim() : "Regroup",
    lat,
    lng,
    by: typeof r.by === "string" ? r.by : null,
    atMs: Number.isFinite(atMs) ? atMs : 0,
  };
}

export function roomStop(room: Pick<RoomRow, "stop"> | null | undefined): RoomStop | null {
  return room ? parseStop(room.stop) : null;
}

/** Host and Convoy leader can set and clear the stop (set_stop enforces it too). */
export function canRegroup(room: RoomRow | null, userId: string | null): boolean {
  if (!room || !userId || room.status !== "active") return false;
  return room.host_id === userId || (room.mode === "leader" && room.leader_id === userId);
}

/**
 * Where this member is heading right now: the stop while one is set (and
 * they're a traveler who hasn't arrived), otherwise the mode's destination.
 * Routes, ETAs and Navigate use this; arrival detection does not.
 */
export function routeTargetFor(strategy: ModeStrategy, snap: ClientSnapshot, userId: string): EffectiveDest | null {
  const stop = roomStop(snap.room);
  const m = snap.members[userId];
  if (stop && m && m.role === "traveler" && m.arrivedAt == null) {
    return { lat: stop.lat, lng: stop.lng, label: stop.label, kind: "stop" };
  }
  return strategy.effectiveDestinationFor(snap, userId);
}

export function arrivalRadiusM(room: Pick<RoomRow, "settings"> | null | undefined): number {
  const r = room?.settings.arrival_radius_m;
  return Number.isFinite(r) && (r as number) > 0 ? (r as number) : DEFAULT_ARRIVAL_RADIUS_M;
}

/** Within the arrival radius of the stop (a little extra for GPS jitter). */
export function isAtStop(m: MemberLive, stop: RoomStop, radiusM: number): boolean {
  if (!m.pos) return false;
  return haversineMeters(m.pos.lat, m.pos.lng, stop.lat, stop.lng) <= radiusM * 1.5;
}

/** Who's at the stop, out of the travelers still on the way. */
export function stopProgress(
  members: MemberLive[],
  stop: RoomStop,
  radiusM: number,
): { here: string[]; total: number } {
  const going = members.filter((m) => m.role === "traveler" && m.arrivedAt == null);
  return { here: going.filter((m) => isAtStop(m, stop, radiusM)).map((m) => m.userId), total: going.length };
}
