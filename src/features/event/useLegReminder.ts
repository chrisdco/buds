import { useEffect, useRef } from "react";

import { cancelPlannedReminder, scheduleLocalReminder } from "@/services/notifications";

import { stopTime } from "./itinerary";
import { reminderAtMs, type LegPlan } from "./schedule";

// One local reminder for the leg ahead (E2): "Leave by 7:10 to make
// Reception at 7:30", 10 min before leave-by, so it reaches you with the
// phone in your pocket. Rescheduled only when leave-by moves by 5 min or
// more, not on every ETA wobble.

const STEP_MS = 5 * 60_000;

export function useLegReminder(plan: LegPlan | null, nowMs: number): void {
  const at = plan ? reminderAtMs(plan, nowMs) : null;
  const key = plan && at != null ? `${plan.stop.label}|${Math.round(plan.leaveByMs / STEP_MS)}` : null;
  const scheduled = useRef<string | null>(null);
  const latest = useRef({ plan, at });
  // Runs before the scheduling effect below (effects run in order).
  useEffect(() => {
    latest.current = { plan, at };
  });

  useEffect(() => {
    let cancelled = false;
    const { plan: p, at: when } = latest.current;
    if (key && p && when != null) {
      void scheduleLocalReminder({
        title: `Leave by ${stopTime(p.leaveByMs)}`,
        body: `To make ${p.stop.label} at ${stopTime(p.atMs)}.`,
        atMs: when,
      }).then((id) => {
        if (cancelled && id) void cancelPlannedReminder(id);
        else scheduled.current = id;
      });
    }
    return () => {
      cancelled = true;
      const id = scheduled.current;
      scheduled.current = null;
      if (id) void cancelPlannedReminder(id);
    };
  }, [key]);
}
