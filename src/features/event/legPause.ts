import { setMySharing } from "@/services/location/setMySharing";
import { useMembersStore } from "@/stores/membersStore";
import { useSessionStore } from "@/stores/sessionStore";
import { useUiStore } from "@/stores/uiStore";

// "Pause sharing until we move on" (E2): sharing goes off while you wait
// at a stop, and comes back on by itself when the host moves the group to
// the next stop. Remembered for this app session only: after a restart
// you turn it back on from the room (settings shows it off).

const pausedAt = new Map<string, number>(); // roomId -> stop index paused at

export function pauseForLeg(roomId: string, idx: number): void {
  pausedAt.set(roomId, idx);
  void setMySharing(roomId, false).then((r) => {
    if (!r.ok) {
      pausedAt.delete(roomId);
      useUiStore.getState().pushAlerts([{ id: "pause-err", severity: "warn", title: "Couldn't pause sharing" }]);
      return;
    }
    useUiStore.getState().pushAlerts([
      { id: "pause-ok", severity: "info", title: "Sharing paused. It comes back on at the next stop." },
    ]);
  });
}

export function isPausedForLeg(roomId: string): boolean {
  return pausedAt.has(roomId);
}

/** The group moved on: turn sharing back on if we paused it for the wait. */
export function resumeAfterLeg(roomId: string, newIdx: number): boolean {
  const idx = pausedAt.get(roomId);
  if (idx == null || newIdx <= idx) return false;
  pausedAt.delete(roomId);
  const me = useSessionStore.getState().userId;
  // Already back on (turned on by hand): nothing to do.
  if (me && useMembersStore.getState().members[me]?.sharing) return false;
  void setMySharing(roomId, true);
  return true;
}

/** Test seam. */
export function resetLegPauses(): void {
  pausedAt.clear();
}
