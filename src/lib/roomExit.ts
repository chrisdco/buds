import { clockTime } from "@/lib/time";
import type { RoomRow } from "@/types/contracts";

export type ExitReason = "ended" | "kicked" | "not_member";

/** The recap offers "Tell them you're home" under this title. */
export const YOU_ARE_HOME = "You're home";

/** What you send to someone who wasn't watching. */
export function homeMessage(homeAtMs: number): string {
  return `I got home at ${clockTime(homeAtMs)}.`;
}

const EXIT_MESSAGES: Record<ExitReason, string> = {
  ended: "This trip has ended.",
  kicked: "The host removed you from this trip.",
  not_member: "You're no longer a member of this trip.",
};

/**
 * What to tell someone whose room just closed. "Home safe" is a promise
 * people act on, so it needs the server's arrival mark: a host who ends the
 * sharing by hand isn't home.
 */
export function roomExitMessage(
  reason: ExitReason,
  room: Pick<RoomRow, "host_id" | "settings"> | null,
  myUserId: string | null,
  hostName: string | null,
  homeAtMs: number | null,
): { title: string; body: string } {
  if (reason === "ended" && room?.settings.stop_on_arrival && homeAtMs != null) {
    return room.host_id === myUserId
      ? { title: YOU_ARE_HOME, body: "Sharing stopped." }
      : { title: "Home safe", body: `${hostName ?? "Your bud"} got home at ${clockTime(homeAtMs)}, so sharing stopped.` };
  }
  // Time ran out, they stopped it by hand, or this phone was away: don't guess.
  if (reason === "ended" && room?.settings.stop_on_arrival && room.host_id !== myUserId) {
    return { title: "Sharing stopped", body: `Buds can't tell if ${hostName ?? "your bud"} got home. Check with them.` };
  }
  return { title: "Trip over", body: EXIT_MESSAGES[reason] };
}
