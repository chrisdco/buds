import AsyncStorage from "@react-native-async-storage/async-storage";

export interface PlannedPlace {
  name: string;
  address: string;
  lat: number;
  lng: number;
}

export interface PlannedTrip {
  id: string;
  place: PlannedPlace;
  /** Fire time, epoch ms. */
  atMs: number;
  /** expo-notifications identifier, when a reminder was scheduled. */
  notifId: string | null;
  /** Reminded this many minutes early; missing = when it's time to go. */
  leadMin?: number;
}

const KEY = "buds.plannedTrips";
/** Set once Buds has offered exact reminder times. */
export const ASKED_EXACT_KEY = "buds.askedExactReminders";
export const MAX_PLANNED = 5;

function fmtTime(atMs: number): string {
  return new Date(atMs).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

/** "Today" / "Tomorrow" by calendar day (local time), never by elapsed hours. */
function dayWord(atMs: number, nowMs: number): "Today" | "Tomorrow" | null {
  const day = (ms: number) => {
    const d = new Date(ms);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  };
  // Round: DST days are 23/25h long.
  const diffDays = Math.round((day(atMs) - day(nowMs)) / 86_400_000);
  return diffDays === 0 ? "Today" : diffDays === 1 ? "Tomorrow" : null;
}

/** Earliest a plan may be set for, and how far ahead (reminders past a month are noise). */
export const MIN_LEAD_MS = 5 * 60_000;
export const MAX_AHEAD_MS = 30 * 86_400_000;

/** How early a reminder can come. */
export const LEAD_CHOICES = [
  { min: 0, label: "On time", a11y: "Remind me on time" },
  { min: 15, label: "15 min", a11y: "Remind me 15 minutes before" },
  { min: 30, label: "30 min", a11y: "Remind me 30 minutes before" },
  { min: 60, label: "1 hour", a11y: "Remind me 1 hour before" },
] as const;
export const DEFAULT_LEAD_MIN = 15;

/**
 * When the reminder goes off and how early that really is. Leaving in ten
 * minutes with a 15-minute reminder means one at the time itself, never
 * one in the past that wouldn't fire.
 */
export function reminderFor(atMs: number, leadMin: number, nowMs: number): { atMs: number; leadMin: number } {
  const early = atMs - leadMin * 60_000;
  return early > nowMs + 60_000 ? { atMs: early, leadMin } : { atMs, leadMin: 0 };
}

/** "Today 7:00 PM", "Tomorrow 9:00 AM", or "Sat 8 Nov, 10:00 AM". */
export function whenLabel(atMs: number, nowMs: number): string {
  const day = dayWord(atMs, nowMs);
  if (day) return `${day} ${fmtTime(atMs)}`;
  const date = new Date(atMs).toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" });
  return `${date}, ${fmtTime(atMs)}`;
}

/** Why a picked time can't be used, or null when it's fine. */
export function planTimeError(atMs: number, nowMs: number): string | null {
  if (atMs < nowMs + MIN_LEAD_MS) return "Pick a time at least 5 minutes from now.";
  if (atMs > nowMs + MAX_AHEAD_MS) return "Plans can be up to 30 days ahead.";
  return null;
}

/** "In 45m" / "In 3h" / "Tomorrow 8:00 AM" / "Sat 8 Nov, 10:00 AM" for rows. */
export function countdownLabel(atMs: number, nowMs: number): string {
  const diff = atMs - nowMs;
  if (diff <= 0) return "Due now";
  const mins = Math.round(diff / 60_000);
  if (mins < 60) return `In ${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 20) return `In ${hours}h`;
  return whenLabel(atMs, nowMs);
}

function isPlannedTrip(t: unknown): t is PlannedTrip {
  if (typeof t !== "object" || t === null) return false;
  const p = t as Record<string, unknown>;
  const place = p.place as Record<string, unknown> | undefined;
  return (
    typeof p.id === "string" &&
    typeof place === "object" &&
    place !== null &&
    typeof place.name === "string" &&
    typeof p.atMs === "number" &&
    Number.isFinite(p.atMs)
  );
}

export async function getPlannedTrips(nowMs = Date.now()): Promise<PlannedTrip[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (!Array.isArray(parsed)) return [];
    // Prune the past on read; trips fire once via notification.
    return parsed.filter(isPlannedTrip).filter((t) => t.atMs > nowMs - 15 * 60_000);
  } catch {
    return [];
  }
}

/** Display order: the next one to happen comes first. */
export function soonestFirst(trips: PlannedTrip[]): PlannedTrip[] {
  return [...trips].sort((a, b) => a.atMs - b.atMs);
}

async function writePlanned(trips: PlannedTrip[]): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(trips.slice(0, MAX_PLANNED)));
  } catch {
    // Convenience state only.
  }
}

/**
 * Saves a trip (newest first, capped). Returns the kept list plus any trips
 * the cap evicted, so the caller can cancel their scheduled reminders —
 * otherwise an evicted trip's notification still fires and its tap finds
 * nothing to open.
 */
export async function addPlannedTrip(
  trip: PlannedTrip,
): Promise<{ trips: PlannedTrip[]; evicted: PlannedTrip[] }> {
  const trips = await getPlannedTrips();
  const all = [trip, ...trips.filter((t) => t.id !== trip.id)];
  const next = all.slice(0, MAX_PLANNED);
  await writePlanned(next);
  return { trips: next, evicted: all.slice(MAX_PLANNED) };
}

export async function removePlannedTrip(id: string): Promise<PlannedTrip[]> {
  const trips = await getPlannedTrips();
  const next = trips.filter((t) => t.id !== id);
  await writePlanned(next);
  return next;
}

export function plannedTripId(): string {
  return `plan-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
}

/** Local midnight of the day containing `ms`. */
export function dayStart(ms: number): number {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** The next `count` days a plan can start on, as calendar buttons. */
export function nextDays(
  nowMs: number,
  count: number,
): { dayMs: number; top: string; bottom: string; label: string }[] {
  const first = new Date(dayStart(nowMs + MIN_LEAD_MS));
  return Array.from({ length: count }, (_, i) => {
    // By calendar date, so DST days don't shift it.
    const d = new Date(first.getFullYear(), first.getMonth(), first.getDate() + i);
    const word = dayWord(d.getTime(), nowMs);
    return {
      dayMs: d.getTime(),
      top: word === "Today" ? word : d.toLocaleDateString([], { weekday: "short" }),
      bottom: String(d.getDate()),
      label: word ?? d.toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" }),
    };
  });
}

const STEP_MS = 5 * 60_000;

/** Where the wheel opens: the time already set, or an hour from now, on a 5-minute mark. */
export function firstPlanTime(atMs: number | null, nowMs: number): number {
  const usable = atMs != null && planTimeError(atMs, nowMs) == null;
  return Math.ceil((usable ? atMs : nowMs + 3_600_000) / STEP_MS) * STEP_MS;
}

export function clockOf(ms: number): { hour: number; minute: number } {
  const d = new Date(ms);
  return { hour: d.getHours(), minute: Math.floor(d.getMinutes() / 5) * 5 };
}

export function timeOn(dayMs: number, hour: number, minute: number): number {
  const d = new Date(dayMs);
  d.setHours(hour, minute, 0, 0);
  return d.getTime();
}

/** Same clock as every other time in the app, which follows the locale. */
export function uses24h(): boolean {
  return /13/.test(fmtTime(new Date(2026, 0, 1, 13, 0).getTime()));
}
