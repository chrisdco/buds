import { haversineMeters } from "@/lib/geo";

import { stopTime, type EventState, type EventStop } from "./itinerary";

// Event rooms, part E2 (docs/next-features.md §4): the schedule. A stop
// with a planned time gets a "Leave by" from your ETA, a reminder before
// it, and while you wait at a stop you can pause sharing until the group
// moves on. All worked out on the phone; nothing new is stored.

/** Arrive this early: parking, finding the gate. */
export const LEAVE_BUFFER_MS = 5 * 60_000;
/** The reminder fires this long before you need to leave. */
export const REMIND_BEFORE_MS = 10 * 60_000;
/** Pausing is offered only with at least this long to wait. */
export const PAUSE_MIN_WAIT_MS = 30 * 60_000;

/** Rough drive time when there's no route yet (city roads, ~35 km/h, 1.3x detour). */
export function estimateDriveS(distM: number): number {
  return Math.round((distM * 1.3) / (35_000 / 3600));
}

export interface LegPlan {
  stop: EventStop;
  /** The stop's planned time. */
  atMs: number;
  leaveByMs: number;
  /** From the route (false) or a straight-line guess (true). */
  estimate: boolean;
  /** Already past leave-by: when you'd get there if you left now. */
  lateArriveMs: number | null;
}

/**
 * The leg the schedule is about: the current stop while you're on your way,
 * the next one once you've arrived. Null when that stop has no time.
 */
export function legPlan(args: {
  event: EventState;
  arrived: boolean;
  /** My route ETA to the current stop, if known. */
  routeEtaS: number | null;
  me: { lat: number; lng: number } | null;
  nowMs: number;
}): LegPlan | null {
  const { event, arrived, routeEtaS, me, nowMs } = args;
  const stop = arrived ? event.next : event.current;
  if (!stop || stop.atMs == null) return null;
  let etaS: number | null = null;
  let estimate = false;
  if (!arrived && routeEtaS != null) {
    etaS = routeEtaS;
  } else if (me) {
    etaS = estimateDriveS(haversineMeters(me.lat, me.lng, stop.lat, stop.lng));
    estimate = true;
  }
  if (etaS == null) return null;
  const leaveByMs = stop.atMs - etaS * 1000 - LEAVE_BUFFER_MS;
  return {
    stop,
    atMs: stop.atMs,
    leaveByMs,
    estimate,
    lateArriveMs: leaveByMs < nowMs ? nowMs + etaS * 1000 : null,
  };
}

/** "Leave by 7:10 for 7:30", or "About 12 min late (7:42)". */
export function legPlanLabel(p: LegPlan): string {
  if (p.lateArriveMs != null) {
    const lateMin = Math.round((p.lateArriveMs - p.atMs) / 60_000);
    return lateMin > 0 ? `About ${lateMin} min late (${stopTime(p.lateArriveMs)})` : `On time for ${stopTime(p.atMs)}`;
  }
  return `Leave ${p.estimate ? "around" : "by"} ${stopTime(p.leaveByMs)} for ${stopTime(p.atMs)}`;
}

/** When to remind, or null if it's already too late to bother. */
export function reminderAtMs(p: LegPlan, nowMs: number): number | null {
  const at = p.leaveByMs - REMIND_BEFORE_MS;
  return at > nowMs + 60_000 ? at : null;
}

/**
 * Offer "Pause sharing until we move on" while waiting at a stop: you've
 * arrived, you're sharing, there's a next stop, and it isn't soon.
 */
export function canPauseForLeg(args: {
  event: EventState;
  arrived: boolean;
  sharing: boolean;
  plan: LegPlan | null;
  nowMs: number;
}): boolean {
  const { event, arrived, sharing, plan, nowMs } = args;
  if (!arrived || !sharing || !event.next) return false;
  return plan == null || plan.leaveByMs - nowMs >= PAUSE_MIN_WAIT_MS;
}
