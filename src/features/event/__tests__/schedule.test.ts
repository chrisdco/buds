import type { EventState } from "@/features/event/itinerary";
import {
  LEAVE_BUFFER_MS,
  PAUSE_MIN_WAIT_MS,
  REMIND_BEFORE_MS,
  canPauseForLeg,
  estimateDriveS,
  legPlan,
  legPlanLabel,
  reminderAtMs,
} from "@/features/event/schedule";

const NOW = Date.parse("2026-12-12T10:00:00Z");
const MIN = 60_000;

function ev(curAt: number | null, nextAt: number | null): EventState {
  const cur = { label: "Lunch", lat: 19.0, lng: 72.8, atMs: curAt };
  const next = { label: "Reception", lat: 19.05, lng: 72.8, atMs: nextAt };
  return { stops: [cur, next], idx: 0, current: cur, next };
}

describe("legPlan", () => {
  it("uses my route ETA on the way to the current stop", () => {
    const p = legPlan({ event: ev(NOW + 60 * MIN, null), arrived: false, routeEtaS: 20 * 60, me: null, nowMs: NOW })!;
    expect(p.stop.label).toBe("Lunch");
    expect(p.leaveByMs).toBe(NOW + 60 * MIN - 20 * MIN - LEAVE_BUFFER_MS);
    expect(p.estimate).toBe(false);
    expect(p.lateArriveMs).toBeNull();
  });

  it("looks at the next stop once I've arrived, with a distance estimate", () => {
    const p = legPlan({
      event: ev(null, NOW + 90 * MIN),
      arrived: true,
      routeEtaS: 999,
      me: { lat: 19.0, lng: 72.8 },
      nowMs: NOW,
    })!;
    expect(p.stop.label).toBe("Reception");
    expect(p.estimate).toBe(true);
    expect(p.leaveByMs).toBe(NOW + 90 * MIN - estimateDriveS(5560) * 1000 - LEAVE_BUFFER_MS);
  });

  it("says how late when leave-by has passed", () => {
    const p = legPlan({ event: ev(NOW + 10 * MIN, null), arrived: false, routeEtaS: 22 * 60, me: null, nowMs: NOW })!;
    expect(p.lateArriveMs).toBe(NOW + 22 * MIN);
    expect(legPlanLabel(p)).toMatch(/^About 12 min late/);
  });

  it("needs a time and something to estimate from", () => {
    expect(legPlan({ event: ev(null, null), arrived: false, routeEtaS: 60, me: null, nowMs: NOW })).toBeNull();
    expect(legPlan({ event: ev(NOW + MIN, null), arrived: false, routeEtaS: null, me: null, nowMs: NOW })).toBeNull();
  });
});

describe("reminderAtMs", () => {
  it("reminds before leave-by, unless it's too late", () => {
    const p = legPlan({ event: ev(NOW + 60 * MIN, null), arrived: false, routeEtaS: 600, me: null, nowMs: NOW })!;
    expect(reminderAtMs(p, NOW)).toBe(p.leaveByMs - REMIND_BEFORE_MS);
    expect(reminderAtMs(p, p.leaveByMs - REMIND_BEFORE_MS)).toBeNull();
  });
});

describe("canPauseForLeg", () => {
  const base = { event: ev(null, null), arrived: true, sharing: true, plan: null, nowMs: NOW };
  it("offers a pause while waiting at a stop with a while to go", () => {
    expect(canPauseForLeg(base)).toBe(true);
    const far = legPlan({ ...base, event: ev(null, NOW + 3 * 60 * MIN), routeEtaS: null, me: { lat: 19, lng: 72.8 } });
    expect(canPauseForLeg({ ...base, plan: far })).toBe(true);
  });

  it("not on the way, not when already paused, not at the last stop, not when leaving soon", () => {
    expect(canPauseForLeg({ ...base, arrived: false })).toBe(false);
    expect(canPauseForLeg({ ...base, sharing: false })).toBe(false);
    const last: EventState = { ...ev(null, null), next: null };
    expect(canPauseForLeg({ ...base, event: last })).toBe(false);
    const soon = legPlan({ ...base, event: ev(null, NOW + PAUSE_MIN_WAIT_MS), routeEtaS: null, me: { lat: 19, lng: 72.8 } });
    expect(canPauseForLeg({ ...base, plan: soon })).toBe(false);
  });
});
