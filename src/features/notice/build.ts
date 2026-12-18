import { isActive, statusLabel } from "@/features/room/statuses";
import { formatDurationS } from "@/lib/time";
import { arrivalRadiusM, roomStop, routeTargetFor, stopProgress } from "@/modes/stop";
import { travelers } from "@/modes/shared";
import type { ClientSnapshot, ModeInsights, ModeStrategy } from "@/modes/types";
import type { MemberLive } from "@/types/contracts";

// What the ongoing trip notification says (docs/next-features.md §5), as
// pure data. The layout (src/widgets/trip-notification.tsx) runs in the
// isolated widget runtime with no imports, so every string is made here.

export interface TripNoticeProps {
  /** "Juhu Beach · 7:42 PM": where you're heading and when you'll be there. */
  label: string;
  /** "3 of 5 there", "Sharing paused". */
  headline: string;
  /** "You 12 min · Asha 4 min · Rohan 15 min"; null with no ETAs. */
  people: string | null;
  /** The newest status from someone else: "Rohan: Need fuel". */
  note: string | null;
  sharing: boolean;
  /** Near the destination and not checked in: offer "I'm here". */
  canCheckIn: boolean;
  /** Set by a button press in the notification until the app posts again. */
  pressed: "here" | "share" | null;
}

/** First name, so three people fit on one line. */
const short = (name: string) => name.trim().split(/\s+/)[0] || "Someone";

/** You first, then the nearest and the furthest behind. */
export function peopleLine(
  going: MemberLive[],
  insights: ModeInsights,
  myUserId: string,
  /** Close enough to check in: an ETA there is stale, so say so instead. */
  meClose = false,
): string | null {
  const timed = going
    .map((m) => ({ m, etaS: insights.perMember[m.userId]?.etaS }))
    .filter((x): x is { m: MemberLive; etaS: number } => x.etaS != null)
    .sort((a, b) => a.etaS - b.etaS);
  const me = timed.find((x) => x.m.userId === myUserId);
  const others = timed.filter((x) => x.m.userId !== myUserId);
  const picked = others.length > 2 ? [others[0], others[others.length - 1]] : others;
  const parts = [
    ...(meClose ? ["You're close"] : me ? [`You ${formatDurationS(me.etaS)}`] : []),
    ...picked.map((x) => `${short(x.m.name)} ${formatDurationS(x.etaS)}`),
  ];
  return parts.length > 0 ? parts.join(" · ") : null;
}

export function buildTripNotice(args: {
  snap: ClientSnapshot;
  strategy: ModeStrategy;
  insights: ModeInsights;
  myUserId: string;
  nearDest: boolean;
  nowMs: number;
  /** For status expiry: statuses carry server time. */
  serverNowMs: number;
  formatTime: (ms: number) => string;
}): TripNoticeProps | null {
  const { snap, strategy, insights, myUserId, nowMs } = args;
  const me = snap.members[myUserId];
  if (!me || me.role !== "traveler") return null;

  const people = travelers(snap);
  const arrived = people.filter((m) => m.arrivedAt != null).length;
  const going = people.filter((m) => m.arrivedAt == null);
  const target = routeTargetFor(strategy, snap, myUserId);
  const stop = roomStop(snap.room);
  const myEtaS = me.arrivedAt == null ? insights.perMember[myUserId]?.etaS : undefined;

  const canCheckIn = args.nearDest && me.arrivedAt == null && !stop;
  const place = target?.label?.trim() || snap.room.name;
  const label =
    target && myEtaS != null && !canCheckIn ? `${place} · ${args.formatTime(nowMs + myEtaS * 1000)}` : place;

  let headline: string;
  if (!me.sharing) headline = "Sharing paused";
  else if (stop && going.length > 1) {
    const p = stopProgress(people, stop, arrivalRadiusM(snap.room));
    headline = `${p.here.length} of ${p.total} at the stop`;
  } else if (people.length === 1) headline = me.arrivedAt != null ? "You've arrived" : "Sharing your location";
  else if (arrived === people.length) headline = "Everyone's here";
  else if (target || arrived > 0) headline = `${arrived} of ${people.length} there`;
  else headline = `${people.length} people sharing`;

  const newest = Object.values(snap.members)
    .filter((m) => m.userId !== myUserId)
    .map((m) => ({ name: m.name, status: m.status }))
    .filter((x) => isActive(x.status, args.serverNowMs))
    .sort((a, b) => b.status!.atMs - a.status!.atMs)[0];

  return {
    label,
    headline,
    people: peopleLine(going, insights, myUserId, canCheckIn),
    note: newest ? `${short(newest.name)}: ${statusLabel(newest.status!)}` : null,
    sharing: me.sharing,
    canCheckIn,
    pressed: null,
  };
}
