import Constants from "expo-constants";
import * as Notifications from "expo-notifications";

import { roomsRpc } from "@/services/rpc/rooms";
import { useBudsStore } from "@/stores/budsStore";
import { useRoomStore } from "@/stores/roomStore";

// Push (migration 0022): invites and SOS reach a phone where Buds is closed.
// Everything else is local (services/notifications.ts).

let saved: string | null = null;

/**
 * Tells the server where this phone is, once per run and identity. Never
 * prompts: it only does something once notifications are allowed. A build
 * without Firebase set up gets no address, and the app works as before.
 */
export async function registerForPush(userId: string): Promise<void> {
  try {
    if (!(await Notifications.getPermissionsAsync()).granted) return;
    const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
    if (!projectId) return;
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    const key = `${userId}:${token}`;
    if (saved === key) return;
    const res = await roomsRpc.savePushToken(token);
    if (res.ok) saved = key;
  } catch {
    // Offline, or no Firebase in this build: the next start tries again.
  }
}

type PushData = Record<string, unknown> | null | undefined;

/** Where a tapped push leads. The payload is data: only known shapes route. */
export function pushHref(data: PushData): `/join/${string}` | `/room/${string}` | null {
  if (data?.kind === "invite" && typeof data.code === "string" && /^[A-Z2-9]{6}$/.test(data.code)) {
    return `/join/${data.code}`;
  }
  if (data?.kind === "sos" && typeof data.room === "string" && /^[0-9a-f-]{36}$/.test(data.room)) {
    return `/room/${data.room}`;
  }
  return null;
}

/**
 * A push that lands while Buds is on screen. SOS for the room you're looking
 * at already has its red banner; an invite refreshes Home and still shows.
 */
export function showWhileOpen(data: PushData): boolean {
  if (data?.kind === "sos") return useRoomStore.getState().room?.id !== data.room;
  if (data?.kind === "invite") void useBudsStore.getState().refreshInvites();
  return true;
}
