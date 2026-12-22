import { colorForUser } from "@/constants/theme";
import type { ActiveRoomRef } from "@/lib/activeRoom";
import type { PlannedTrip } from "@/lib/planned";
import { arrivalRadiusM, roomStop, routeTargetFor, stopProgress } from "@/modes/stop";
import { travelers } from "@/modes/shared";
import type { ClientSnapshot, ModeInsights, ModeStrategy } from "@/modes/types";

// What the Trip and Pair widgets say (docs/design.md "Widgets"), as pure
// data: their layouts run in the isolated widget runtime with no imports.
//
// A widget can't run app code, and nobody redraws it while the phone sleeps,
// so two rules shape the words:
//  - Clock times and weekdays ("12:52", "Friday"), never "12 min" or
//    "tomorrow", which go wrong on their own.
//  - `views` is a queue. Each one holds until its time is up, then the next
//    takes over at the widget's own hourly redraw, app or no app.

export type WidgetPose = "waiting" | "moving" | "together" | "asleep";

export interface RoadDot {
  label: string;
  color: string;
  /** 0 where they set off, 1 there. */
  at: number;
}

export interface TripView {
  /** Shown until this time (epoch ms); null for good. */
  untilMs?: number | null;
  /** What's going on, for deciding what can't wait. Not shown. */
  kind: "live" | "close" | "there" | "paused" | "next" | "idle";
  eyebrow: string;
  headline: string;
  /** Top right: "1 of 5 there". */
  side?: string | null;
  foot?: string | null;
  cta: string;
  url: string;
  /** Furthest along last, so the front drawn on top; empty = a quiet road. */
  dots: RoadDot[];
  pose: WidgetPose;
  /** The Pair widget is small: its own two lines. */
  pairTop: string;
  pairMain: string;
}

export interface TripWidgetProps {
  views: TripView[];
}

const HOUR = 3_600_000;
/** No word from the app for this long: stop claiming to know. */
export const LIVE_FOR_MS = HOUR;
/** A trip you stepped out of stays on offer this long. */
export const PAUSED_FOR_MS = 12 * HOUR;
const MAX_DOTS = 5;

const first = (name: string) => name.trim().split(/\s+/)[0] || "Someone";
/** By character, not code unit: an emoji name must not be cut in half. */
const initial = (name: string) => (Array.from(name.trim())[0] ?? "?").toUpperCase();

/**
 * How far along: 1 minus what's left of the longest they've been from the
 * place. Rounded to steps, so standing in traffic isn't a change.
 */
export function roadStep(leftM: number | null, farthestM: number): number {
  if (leftM == null || farthestM <= 0) return 0;
  const at = 1 - leftM / farthestM;
  return Math.max(0, Math.min(0.95, Math.round(at * 20) / 20));
}

export function buildLiveViews(args: {
  snap: ClientSnapshot;
  strategy: ModeStrategy;
  insights: ModeInsights;
  myUserId: string;
  nearDest: boolean;
  nowMs: number;
  /** 0-1 per person (roadStep), from whoever keeps the distances. */
  progress: Record<string, number>;
  formatTime: (ms: number) => string;
  /** Trip photos are on: offered once everyone is there. */
  photos?: boolean;
}): TripView[] | null {
  const { snap, strategy, insights, myUserId, nowMs, formatTime } = args;
  const me = snap.members[myUserId];
  if (!me) return null;
  const people = travelers(snap);
  const there = people.filter((m) => m.arrivedAt != null);
  const going = people.filter((m) => m.arrivedAt == null);
  const target = routeTargetFor(strategy, snap, myUserId);
  const place = target?.label?.trim() || snap.room.name;
  const url = `buds://room/${snap.room.id}`;
  const etaS = (id: string) => insights.perMember[id]?.etaS;
  const alone = people.length <= 1;
  const all = people.length > 0 && going.length === 0;
  const stop = roomStop(snap.room);

  let side: string | null = null;
  if (stop && going.length > 1) {
    const p = stopProgress(people, stop, arrivalRadiusM(snap.room));
    side = `${p.here.length} of ${p.total} at the stop`;
  } else if (!alone && !all) side = target || there.length > 0 ? `${there.length} of ${people.length} there` : `${people.length} sharing`;

  const timed = going
    .filter((m) => m.userId !== myUserId)
    .map((m) => ({ m, s: etaS(m.userId) }))
    .filter((x): x is { m: (typeof going)[number]; s: number } => x.s != null)
    .sort((a, b) => a.s - b.s);
  const last = timed[timed.length - 1];
  const lastLine = last
    ? `${first(last.m.name)}${timed.length > 1 || me.arrivedAt != null ? " is last," : " arrives"} ${formatTime(nowMs + last.s * 1000)}`
    : null;

  const mine = etaS(myUserId);
  const traveling = me.role === "traveler";
  let kind: TripView["kind"] = "live";
  let headline: string;
  let foot = lastLine;
  if (all) {
    kind = "there";
    headline = alone ? "You've arrived" : "Everyone's here";
    const order = [...there].sort((a, b) => String(a.arrivedAt).localeCompare(String(b.arrivedAt)));
    if (!alone) foot = order[0].userId === myUserId ? "You were first" : `${first(order[0].name)} was first`;
  } else if (traveling && !me.sharing) {
    headline = "Sharing paused";
  } else if (me.arrivedAt != null) headline = "You're there";
  else if (traveling && args.nearDest && !stop) {
    kind = "close";
    headline = "You're close";
  } else if (traveling && mine != null) headline = `You arrive ${formatTime(nowMs + mine * 1000)}`;
  else if (!target) headline = alone ? "Sharing your location" : "Sharing live";
  else headline = "On the way";

  // You, the three furthest along, and whoever is last: five fit the road.
  const ranked = people
    .map((m) => ({ m, at: m.arrivedAt != null ? 1 : (args.progress[m.userId] ?? 0) }))
    .sort((a, b) => a.at - b.at || a.m.userId.localeCompare(b.m.userId));
  const others = ranked.filter((x) => x.m.userId !== myUserId);
  const room = MAX_DOTS - (ranked.length - others.length);
  const shown = new Set(others.length <= room ? others : [others[0], ...others.slice(-(room - 1))]);
  const dots = target
    ? ranked
        .filter((x) => x.m.userId === myUserId || shown.has(x))
        .map((x) => ({
          label: x.m.userId === myUserId ? "You" : initial(x.m.name),
          color: colorForUser(x.m.userId),
          at: x.at,
        }))
    : [];

  const photosNext = args.photos === true && all && !alone && traveling;
  const live: TripView = {
    untilMs: nowMs + LIVE_FOR_MS,
    kind,
    eyebrow: place,
    headline,
    side,
    foot,
    cta: kind === "close" ? "Check in" : photosNext ? "Add photos" : "Open map",
    url: photosNext ? `buds://album/${snap.room.id}` : url,
    dots,
    pose: all ? "together" : there.length > 0 || going.some((m) => (args.progress[m.userId] ?? 0) > 0.05) ? "moving" : "waiting",
    pairTop: side ?? place,
    pairMain: all ? (alone ? "You're there" : "Together") : kind === "close" ? "Almost" : !traveling || me.sharing ? "On the way" : "Paused",
  };
  return [live, pausedView({ id: snap.room.id, name: snap.room.name }, nowMs + PAUSED_FOR_MS)];
}

/** Still in the room as far as we know, but nothing is coming in. */
function pausedView(room: Pick<ActiveRoomRef, "id" | "name">, untilMs: number): TripView {
  return {
    untilMs,
    kind: "paused",
    eyebrow: room.name,
    headline: "Still on this trip?",
    side: null,
    foot: "Open it to see everyone",
    cta: "Rejoin",
    url: `buds://room/${room.id}`,
    dots: [],
    pose: "waiting",
    pairTop: room.name,
    pairMain: "Still on?",
  };
}

const weekday = (ms: number) => new Date(ms).toLocaleDateString([], { weekday: "long" });
const date = (ms: number) => new Date(ms).toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" });
/** "Friday 6:00 PM", or with the date once a weekday could mean two days. */
const when = (ms: number, nowMs: number, formatTime: (ms: number) => string) =>
  `${ms - nowMs < 6 * 24 * HOUR ? weekday(ms) : date(ms)} ${formatTime(ms)}`;

/** Between trips: the one you left open, then what's planned, then nothing. */
export function buildRestViews(args: {
  active: ActiveRoomRef | null;
  planned: PlannedTrip[];
  recents: ActiveRoomRef[];
  nowMs: number;
  formatTime: (ms: number) => string;
}): TripView[] {
  const { active, nowMs, formatTime } = args;
  const views: TripView[] = [];
  const recent = active && args.recents.find((r) => r.id === active.id);
  if (active && recent?.endedAtMs == null) {
    const until = (recent?.lastAtMs ?? nowMs) + PAUSED_FOR_MS;
    if (until > nowMs) views.push(pausedView(active, until));
  }
  for (const t of [...args.planned].sort((a, b) => a.atMs - b.atMs)) {
    const untilMs = t.atMs + 15 * 60_000;
    if (untilMs <= nowMs) continue;
    const at = when(t.atMs, nowMs, formatTime);
    views.push({
      untilMs,
      kind: "next",
      eyebrow: "Next trip",
      headline: t.place.name,
      side: null,
      foot: at,
      cta: "See plan",
      url: `buds://planned/${t.id}`,
      dots: [],
      pose: "waiting",
      pairTop: t.place.name,
      pairMain: at,
    });
  }
  const last = args.recents.find((r) => r.id !== active?.id || r.endedAtMs != null);
  views.push({
    untilMs: null,
    kind: "idle",
    eyebrow: "No trips planned",
    headline: "Where to next?",
    side: null,
    foot: last ? `Last: ${last.name}` : null,
    cta: "Start a trip",
    url: "buds://create",
    dots: [],
    pose: "asleep",
    pairTop: "No trips planned",
    pairMain: "Resting",
  });
  return views;
}
