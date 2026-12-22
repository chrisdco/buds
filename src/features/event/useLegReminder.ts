import { useEffect, useRef } from "react";

import { setLocalReminder } from "@/services/notifications";

import { stopTime } from "./itinerary";
import { reminderAtMs, type LegPlan } from "./schedule";

// One local reminder for the leg ahead (E2): "Leave by 7:10 to make
// Reception at 7:30", 10 min before leave-by, so it reaches you with the
// phone in your pocket. Rescheduled only when leave-by moves by 5 min or
// more, not on every ETA wobble. One id per room: reopening the app
// replaces the reminder instead of adding another.

const STEP_MS = 5 * 60_000;

export function useLegReminder(roomId: string | undefined, plan: LegPlan | null, nowMs: number): void {
  const at = plan ? reminderAtMs(plan, nowMs) : null;
  const key = plan && at != null ? `${plan.stop.label}|${Math.round(plan.leaveByMs / STEP_MS)}` : null;
  const latest = useRef({ plan, at });
  // Runs before the scheduling effect below (effects run in order).
  useEffect(() => {
    latest.current = { plan, at };
  });

  useEffect(() => {
    if (!roomId) return;
    const { plan: p, at: when } = latest.current;
    void setLocalReminder(
      `leg:${roomId}`,
      key && p && when != null
        ? {
            title: `Leave by ${stopTime(p.leaveByMs)}`,
            body: `To make ${p.stop.label} at ${stopTime(p.atMs)}.`,
            atMs: when,
          }
        : null,
    );
  }, [roomId, key]);

  // Leaving the room drops it.
  useEffect(() => {
    if (!roomId) return;
    return () => void setLocalReminder(`leg:${roomId}`, null);
  }, [roomId]);
}
