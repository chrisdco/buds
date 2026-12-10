import * as Haptics from "expo-haptics";
import { useCallback, useMemo } from "react";

import { serverOffsetMs } from "@/lib/time";
import { roomsRpc } from "@/services/rpc/rooms";
import { useMembersStore } from "@/stores/membersStore";
import { useUiStore } from "@/stores/uiStore";
import type { MemberLive } from "@/types/contracts";

import { isActive, statusLabel, type MemberStatus, type StatusDraft } from "./statuses";

// Quick statuses for the room screen: everyone's active status (for the
// member rows) and our own set/clear. Server-attested like SOS: set_status()
// writes the row, the member_change broadcast carries it.

export function useRoomStatus(args: {
  roomId: string | undefined;
  myUserId: string | null;
  isTraveler: boolean;
  membersMap: Record<string, MemberLive>;
  nowMs: number;
}) {
  const { roomId, myUserId, isTraveler, membersMap, nowMs } = args;
  // `at` is a server time, so expiry compares on the server clock.
  const serverNowMs = nowMs + serverOffsetMs();

  const byUser = useMemo(() => {
    const out: Record<string, MemberStatus> = {};
    for (const m of Object.values(membersMap)) {
      if (isActive(m.status, serverNowMs)) out[m.userId] = m.status;
    }
    return out;
  }, [membersMap, serverNowMs]);

  const mine = (myUserId && byUser[myUserId]) || null;

  const set = useCallback(
    (draft: StatusDraft | null) => {
      if (!roomId || !myUserId || !isTraveler) return;
      void (async () => {
        const res = await roomsRpc.setStatus(roomId, draft);
        if (!res.ok) {
          useUiStore.getState().pushAlerts([
            {
              id: "status-failed",
              severity: "info",
              title: draft ? "Status didn't send — try again" : "Couldn't clear your status — try again",
            },
          ]);
          return;
        }
        useMembersStore.getState().applyMemberRow(res.member);
        void Haptics.selectionAsync().catch(() => {});
        useUiStore.getState().pushAlerts([
          {
            id: `status-mine-${Date.now()}`,
            severity: "info",
            title: draft ? `Shared: ${statusLabel(draft)}` : "Status cleared",
          },
        ]);
      })();
    },
    [roomId, myUserId, isTraveler],
  );

  return { byUser, mine, serverNowMs, set, clear: useCallback(() => set(null), [set]) };
}
