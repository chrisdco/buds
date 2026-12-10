import type { MemberLive, RoomRow } from "@/types/contracts";

// Event rooms, part E1 (docs/next-features.md §4, migration 0019): a room
// joined once for a day or a weekend, with an itinerary. One stop is
// current; the server writes it to the room's destination, so everything
// that follows a destination already follows the event. These helpers read
// the itinerary off the room row.

export interface EventStop {
  label: string;
  lat: number;
  lng: number;
  /** Planned time, if the host gave one. */
  atMs: number | null;
}

export const MAX_EVENT_STOPS = 20;
/** Events run longer than trips; create offers up to this. */
export const EVENT_HOUR_OPTIONS = [12, 24, 48, 72] as const;

export function parseItinerary(raw: unknown): EventStop[] {
  if (!Array.isArray(raw)) return [];
  const out: EventStop[] = [];
  for (const s of raw) {
    if (s == null || typeof s !== "object") continue;
    const r = s as Record<string, unknown>;
    const lat = Number(r.lat);
    const lng = Number(r.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const at = typeof r.at === "string" ? Date.parse(r.at) : NaN;
    out.push({
      label: typeof r.label === "string" && r.label.trim() ? r.label.trim() : "Stop",
      lat,
      lng,
      atMs: Number.isFinite(at) ? at : null,
    });
  }
  return out;
}

export function isEvent(room: Pick<RoomRow, "kind"> | null | undefined): boolean {
  return room?.kind === "event";
}

export interface EventState {
  stops: EventStop[];
  /** Index of the current stop (the room's destination). */
  idx: number;
  current: EventStop | null;
  next: EventStop | null;
}

export function eventState(room: Pick<RoomRow, "kind" | "itinerary" | "current_stop_idx"> | null | undefined): EventState | null {
  if (!room || !isEvent(room)) return null;
  const stops = parseItinerary(room.itinerary);
  const raw = room.current_stop_idx;
  const idx = typeof raw === "number" && raw >= 0 && raw < stops.length ? raw : 0;
  return { stops, idx, current: stops[idx] ?? null, next: stops[idx + 1] ?? null };
}

/** Host or co-host: manages the itinerary and regroup stops. */
export function canManageEvent(
  room: Pick<RoomRow, "host_id" | "status"> | null | undefined,
  userId: string | null,
  members: Record<string, MemberLive>,
): boolean {
  if (!room || !userId || room.status !== "active") return false;
  return room.host_id === userId || members[userId]?.isCohost === true;
}

/** "7:30 pm" in the phone's locale. */
export function stopTime(atMs: number): string {
  return new Date(atMs).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

/** "Stop 2 of 4" */
export function stopCountLabel(s: EventState): string {
  return `Stop ${s.idx + 1} of ${s.stops.length}`;
}
