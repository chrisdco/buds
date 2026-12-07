import type { ActiveRoomRef } from "@/lib/activeRoom";
import { formatDistanceM, type DistanceUnit } from "@/lib/geo";
import { INVITE_ORIGIN } from "@/lib/invite";
import { formatDurationS } from "@/lib/time";
import type { TripTrack } from "@/lib/tripTrack";

// Trip recap card (docs/product-plan.md, stage 2): the numbers and the
// words. Pure, so the screen only lays it out.

/** Trips shorter than this have no "time taken" worth showing. */
const MIN_DURATION_MS = 60_000;
/** A path needs this much to be worth a line and a distance. */
const MIN_DISTANCE_M = 100;

export interface RecapStats {
  /** Start to end (or to the last visit, for a trip still open). */
  durationMs: number | null;
  /** How far you went, from your own recorded path. */
  distanceM: number | null;
  /** You plus everyone else seen in the room. */
  people: number;
}

export function recapStats(trip: ActiveRoomRef, track: TripTrack | null): RecapStats {
  const end = trip.endedAtMs ?? trip.lastAtMs;
  const durationMs =
    trip.startedAtMs != null && end != null && end - trip.startedAtMs >= MIN_DURATION_MS
      ? end - trip.startedAtMs
      : null;
  const distanceM = track && track.distM >= MIN_DISTANCE_M ? track.distM : null;
  return { durationMs, distanceM, people: (trip.buds?.length ?? 0) + 1 };
}

/** "Arrived 14 min in", or null without both times. */
export function arrivalLabel(arrivedAtMs: number | undefined, startedAtMs: number | undefined): string | null {
  if (arrivedAtMs == null || startedAtMs == null) return null;
  const s = Math.max(0, (arrivedAtMs - startedAtMs) / 1000);
  return s < 60 ? "Arrived right away" : `Arrived ${formatDurationS(s)} in`;
}

/** Who arrived, first to last, then everyone else; you included. */
export function arrivalOrder(
  people: { userId: string; name: string }[],
  arrivals: Record<string, number> | undefined,
): { userId: string; name: string; arrivedAtMs?: number }[] {
  const withTimes = people.map((p) => ({ ...p, arrivedAtMs: arrivals?.[p.userId] }));
  return withTimes.sort((a, b) => (a.arrivedAtMs ?? Infinity) - (b.arrivedAtMs ?? Infinity));
}

/** One line of numbers: "42 min · 12 km · 4 people". */
export function statsLine(stats: RecapStats, unit: DistanceUnit): string {
  return [
    stats.durationMs != null ? formatDurationS(stats.durationMs / 1000) : null,
    stats.distanceM != null ? formatDistanceM(stats.distanceM, unit) : null,
    stats.people > 1 ? `${stats.people} people` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Share text: the trip in two lines and where to get Buds. */
export function recapShareText(trip: ActiveRoomRef, stats: RecapStats, unit: DistanceUnit): string {
  const names = (trip.buds ?? []).map((b) => b.name.split(" ")[0]).filter(Boolean);
  const withWho =
    names.length === 0
      ? null
      : names.length <= 3
        ? `with ${names.slice(0, -1).join(", ")}${names.length > 1 ? " and " : ""}${names[names.length - 1]}`
        : `with ${names.slice(0, 2).join(", ")} and ${names.length - 2} more`;
  const head = [trip.destLabel ? `${trip.name}, to ${trip.destLabel}` : trip.name, withWho].filter(Boolean).join(" ");
  const line = statsLine(stats, unit);
  return [head, line || null, `Made with Buds: ${INVITE_ORIGIN}`].filter(Boolean).join("\n");
}

/** Map frame for the recap: the path and the destination. [w, s, e, n]. */
export function recapBounds(
  track: TripTrack | null,
  dest: { lat: number; lng: number } | null,
): [number, number, number, number] | null {
  const pts: [number, number][] = [...(track?.pts ?? [])];
  if (dest) pts.push([dest.lat, dest.lng]);
  if (pts.length === 0) return null;
  let w = Infinity;
  let s = Infinity;
  let e = -Infinity;
  let n = -Infinity;
  for (const [lat, lng] of pts) {
    w = Math.min(w, lng);
    e = Math.max(e, lng);
    s = Math.min(s, lat);
    n = Math.max(n, lat);
  }
  // A single point (or a tiny walk): open it up to about a neighbourhood.
  const pad = 0.004;
  if (e - w < pad) {
    w -= pad / 2;
    e += pad / 2;
  }
  if (n - s < pad) {
    s -= pad / 2;
    n += pad / 2;
  }
  return [w, s, e, n];
}

export { MIN_DISTANCE_M as RECAP_MIN_DISTANCE_M };
