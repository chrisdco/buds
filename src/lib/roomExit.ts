import type { RoomRow } from "@/types/contracts";

export type ExitReason = "ended" | "kicked" | "not_member";

const EXIT_MESSAGES: Record<ExitReason, string> = {
  ended: "This room has ended.",
  kicked: "The host removed you from this room.",
  not_member: "You're no longer a member of this room.",
};

/**
 * What to tell someone whose room just closed. A "share until I get home"
 * room that ends before its safety expiry ended because the host got home
 * (the app or the server stopped it on arrival), which is good news, not a
 * dead end.
 */
export function roomExitMessage(
  reason: ExitReason,
  room: Pick<RoomRow, "host_id" | "settings" | "expires_at"> | null,
  myUserId: string | null,
  hostName: string | null,
  nowMs: number,
): { title: string; body: string } {
  const expired = room?.expires_at != null && Date.parse(room.expires_at) <= nowMs;
  if (reason === "ended" && room?.settings.stop_on_arrival && !expired) {
    return room.host_id === myUserId
      ? { title: "You're home", body: "Sharing stopped." }
      : { title: "Home safe", body: `${hostName ?? "Your bud"} got home, so sharing stopped.` };
  }
  return { title: "Room closed", body: EXIT_MESSAGES[reason] };
}
