import type { ActiveRoomRef } from "@/lib/activeRoom";

// Derived views over the device's recent rooms for Trips and Profile.
// Everything here is computed from what this device saw; there is no
// server-side history.

export interface TripStats {
  trips: number;
  /** Distinct people seen across rooms (not you). */
  buds: number;
  /** Distinct room destinations. */
  places: number;
}

export function tripStats(rooms: ActiveRoomRef[]): TripStats {
  const buds = new Set<string>();
  const places = new Set<string>();
  for (const r of rooms) {
    for (const b of r.buds ?? []) buds.add(b.userId);
    if (r.destLabel) places.add(r.destLabel.trim().toLowerCase());
  }
  return { trips: rooms.length, buds: buds.size, places: places.size };
}

export interface Bud {
  userId: string;
  name: string;
  /** Rooms shared with this person. */
  trips: number;
}

/** People you've been in rooms with, most shared trips first. */
export function frequentBuds(rooms: ActiveRoomRef[], limit = 10): Bud[] {
  const byId = new Map<string, Bud>();
  // rooms are newest first, so the first name seen is the latest one.
  for (const r of rooms) {
    for (const b of r.buds ?? []) {
      const prev = byId.get(b.userId);
      if (prev) prev.trips += 1;
      else byId.set(b.userId, { userId: b.userId, name: b.name, trips: 1 });
    }
  }
  return [...byId.values()].sort((a, b) => b.trips - a.trips).slice(0, limit);
}

/** Rooms you shared with one person, newest first. */
export function tripsWith(rooms: ActiveRoomRef[], userId: string): ActiveRoomRef[] {
  return rooms.filter((r) => r.buds?.some((b) => b.userId === userId));
}

export interface TripSection {
  title: string;
  rooms: ActiveRoomRef[];
}

/**
 * By month, newest first: "December", then "November 2025" once the year
 * differs. Rooms saved by older builds have no timestamp: "Earlier".
 */
export function groupByMonth(rooms: ActiveRoomRef[], nowMs: number): TripSection[] {
  const year = new Date(nowMs).getFullYear();
  const byMonth = new Map<string, TripSection>();
  const undated = rooms.filter((r) => r.lastAtMs == null);
  const dated = rooms.filter((r) => r.lastAtMs != null);
  for (const r of dated.sort((a, b) => (b.lastAtMs ?? 0) - (a.lastAtMs ?? 0))) {
    const d = new Date(r.lastAtMs ?? 0);
    const key = `${d.getFullYear()}-${d.getMonth()}`;
    const section = byMonth.get(key);
    if (section) section.rooms.push(r);
    else {
      const title = d.toLocaleDateString(undefined, d.getFullYear() === year ? { month: "long" } : { month: "long", year: "numeric" });
      byMonth.set(key, { title, rooms: [r] });
    }
  }
  return [...byMonth.values(), ...(undated.length > 0 ? [{ title: "Earlier", rooms: undated }] : [])];
}

/** Lowercase, accents off, so "jose" finds "José". */
const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Trips whose name, place or people contain every word typed. */
export function searchTrips(rooms: ActiveRoomRef[], query: string): ActiveRoomRef[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return rooms;
  return rooms.filter((r) => {
    const text = plain([r.name, r.destLabel ?? "", ...(r.buds ?? []).map((b) => b.name)].join(" "));
    return words.every((w) => text.includes(w));
  });
}

/** "Tue 3 Nov" (this year) or "3 Nov 2025"; null without a timestamp. */
export function shortDate(ms: number | undefined, nowMs: number): string | null {
  if (ms == null) return null;
  const d = new Date(ms);
  const sameYear = d.getFullYear() === new Date(nowMs).getFullYear();
  return d.toLocaleDateString(undefined, sameYear
    ? { weekday: "short", day: "numeric", month: "short" }
    : { day: "numeric", month: "short", year: "numeric" });
}

/** "with Asha, Ben +2" for a row subtitle; null when nobody else was there. */
export function budsLabel(buds: { name: string }[] | undefined): string | null {
  if (!buds || buds.length === 0) return null;
  const names = buds.slice(0, 2).map((b) => b.name);
  const more = buds.length - names.length;
  return `with ${names.join(", ")}${more > 0 ? ` +${more}` : ""}`;
}

/**
 * /create params to repeat a past trip: same mode and name, and the same
 * place when we know its coordinates. Group size and length use defaults.
 */
export function goAgainParams(ref: ActiveRoomRef): Record<string, string> {
  const params: Record<string, string> = { name: ref.name.slice(0, 60) };
  if (ref.mode) params.mode = ref.mode;
  if (ref.emoji) params.emoji = ref.emoji;
  if (ref.destLabel && ref.destLat != null && ref.destLng != null) {
    params.destLat = String(ref.destLat);
    params.destLng = String(ref.destLng);
    params.destLabel = ref.destLabel.slice(0, 80);
  }
  return params;
}
