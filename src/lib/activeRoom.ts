import AsyncStorage from "@react-native-async-storage/async-storage";

import { roomEmoji } from "@/lib/tripEmoji";
import type { MemberRole, RoomMode, SnapshotPayload } from "@/types/contracts";

const KEY = "buds.activeRoom";
const RECENTS_KEY = "buds.recentRooms";
// Years of trips for most people, small enough to stay one read (about
// 200 KB at the very most).
export const MAX_RECENTS = 200;
const MAX_BUDS = 10;

export { KEY as ACTIVE_ROOM_KEY, RECENTS_KEY };

export interface ActiveRoomRef {
  id: string;
  code: string;
  name: string;
  role: MemberRole;
  /** You host this room (rejoin card says Host). Older refs lack it. */
  host?: boolean;
  // Trip details, filled from the room snapshot each time it loads (see
  // recordRoomVisit). Optional: refs saved by older builds lack them.
  mode?: RoomMode;
  /** Trip icon the host picked. */
  emoji?: string;
  destLabel?: string | null;
  /** Room destination coordinates, so "Go again" can reuse the place. */
  destLat?: number | null;
  destLng?: number | null;
  /** Other members seen in the room (not you), newest snapshot wins. */
  buds?: { userId: string; name: string }[];
  /** Last time this device had the room open, ms epoch. */
  lastAtMs?: number;
  /** Trip recap: when the room started and ended (ms epoch). */
  startedAtMs?: number;
  endedAtMs?: number;
  /** Trip recap: when each person arrived (you included), ms epoch by userId. */
  arrivals?: Record<string, number>;
}

function parseMs(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

/** Pure: arrivals so far plus any new ones (first arrival wins). */
export function mergeArrivals(
  prev: Record<string, number> | undefined,
  next: Record<string, number>,
): Record<string, number> | undefined {
  const out = { ...prev };
  for (const [userId, ms] of Object.entries(next)) {
    if (out[userId] == null && Number.isFinite(ms)) out[userId] = ms;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * Pure merge of a room snapshot into its recents entry: what Trips and
 * Profile show (mode, destination, who was there, when). Members who left
 * stay listed; they were still on the trip.
 */
export function mergeVisit(
  ref: ActiveRoomRef,
  snap: SnapshotPayload,
  myUserId: string | null,
  nowMs: number,
): ActiveRoomRef {
  const roomDest = snap.destinations.find((d) => d.member_id == null);
  const buds = snap.members
    .filter((m) => m.user_id !== myUserId)
    .slice(0, MAX_BUDS)
    .map((m) => ({ userId: m.user_id, name: m.display_name }));
  return {
    ...ref,
    name: snap.room.name,
    mode: snap.room.mode,
    emoji: roomEmoji(snap.room.settings) ?? undefined,
    // Hosting can move (auto-promote, transfer): the snapshot is current.
    host: myUserId ? snap.room.host_id === myUserId : ref.host,
    destLabel: roomDest?.label ?? null,
    destLat: roomDest?.lat ?? null,
    destLng: roomDest?.lng ?? null,
    buds,
    lastAtMs: nowMs,
    startedAtMs: parseMs(snap.room.created_at) ?? ref.startedAtMs,
    endedAtMs: parseMs(snap.room.ended_at) ?? ref.endedAtMs,
    arrivals: mergeArrivals(
      ref.arrivals,
      Object.fromEntries(
        snap.members.flatMap((m) => {
          const ms = parseMs(m.arrived_at);
          return ms == null ? [] : [[m.user_id, ms]];
        }),
      ),
    ),
  };
}

export async function getActiveRoom(): Promise<ActiveRoomRef | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as ActiveRoomRef) : null;
  } catch {
    return null;
  }
}

/** The ref for a room you just created or joined, from the RPC result. */
export function activeRefFrom(
  room: { id: string; code: string; name: string; host_id: string },
  member: { user_id: string; role: MemberRole },
): ActiveRoomRef {
  return { id: room.id, code: room.code, name: room.name, role: member.role, host: room.host_id === member.user_id };
}

export function setActiveRoom(ref: ActiveRoomRef): void {
  void AsyncStorage.setItem(KEY, JSON.stringify(ref));
  void pushRecentRoom(ref);
}

export function clearActiveRoom(): void {
  void AsyncStorage.removeItem(KEY);
}

/** Recent trips (most-recent-first, capped) for the Trips list. Self-prunes on failed rejoins. */
export async function getRecentRooms(): Promise<ActiveRoomRef[]> {
  try {
    const raw = await AsyncStorage.getItem(RECENTS_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : null;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (r): r is ActiveRoomRef =>
        typeof r === "object" &&
        r !== null &&
        typeof (r as ActiveRoomRef).id === "string" &&
        typeof (r as ActiveRoomRef).code === "string",
    );
  } catch {
    return [];
  }
}

export async function pushRecentRoom(ref: ActiveRoomRef): Promise<void> {
  try {
    const recents = await getRecentRooms();
    // Keep what earlier visits learned (mode, destination, buds): a rejoin
    // passes only the bare ref. Stamp the visit now so the row has a date
    // even if the snapshot never lands.
    const prev = recents.find((r) => r.id === ref.id);
    const entry: ActiveRoomRef = { ...prev, ...ref, lastAtMs: Date.now() };
    const next = [entry, ...recents.filter((r) => r.id !== ref.id)].slice(0, MAX_RECENTS);
    await AsyncStorage.setItem(RECENTS_KEY, JSON.stringify(next));
  } catch {
    // History is convenience only; never block joining.
  }
}

export async function pruneRecentRoom(id: string): Promise<void> {
  try {
    const recents = await getRecentRooms();
    await AsyncStorage.setItem(
      RECENTS_KEY,
      JSON.stringify(recents.filter((r) => r.id !== id)),
    );
  } catch {
    // Best-effort.
  }
}

/** Updates an existing recents entry from a snapshot; never adds one. */
export async function recordRoomVisit(snap: SnapshotPayload, myUserId: string | null): Promise<void> {
  try {
    const recents = await getRecentRooms();
    const i = recents.findIndex((r) => r.id === snap.room.id);
    if (i < 0) return;
    recents[i] = mergeVisit(recents[i], snap, myUserId, Date.now());
    await AsyncStorage.setItem(RECENTS_KEY, JSON.stringify(recents));
  } catch {
    // History is convenience only.
  }
}

/**
 * The host changed the name, type or icon mid-trip: keep the saved trip in
 * step without waiting for the next snapshot. Writes only on a real change,
 * and never for a room that ended (finishTrip saves that one).
 */
export async function recordRoomChange(room: SnapshotPayload["room"]): Promise<boolean> {
  try {
    if (room.status === "ended") return false;
    const recents = await getRecentRooms();
    const i = recents.findIndex((r) => r.id === room.id);
    if (i < 0) return false;
    const emoji = roomEmoji(room.settings) ?? undefined;
    const ref = recents[i];
    if (ref.name === room.name && ref.mode === room.mode && ref.emoji === emoji) return false;
    recents[i] = { ...ref, name: room.name, mode: room.mode, emoji };
    await AsyncStorage.setItem(RECENTS_KEY, JSON.stringify(recents));
    return true;
  } catch {
    // History is convenience only.
    return false;
  }
}

/**
 * Trip over: stamps the end time and the arrivals seen live (the last
 * snapshot can predate them), so the recap has the whole story.
 */
export async function finishTrip(id: string, endedAtMs: number, arrivals: Record<string, number>): Promise<void> {
  try {
    const recents = await getRecentRooms();
    const i = recents.findIndex((r) => r.id === id);
    if (i < 0) return;
    const ref = recents[i];
    recents[i] = { ...ref, endedAtMs: ref.endedAtMs ?? endedAtMs, arrivals: mergeArrivals(ref.arrivals, arrivals) };
    await AsyncStorage.setItem(RECENTS_KEY, JSON.stringify(recents));
  } catch {
    // History is convenience only.
  }
}

/**
 * Explicit local forget (Trips row delete). Recents are device-local refs,
 * so forgetting is local only: the room itself is untouched and
 * rejoin-by-code keeps working. Server-side end/kick/leave already
 * self-prunes on the next rejoin attempt; no admin propagation exists or is
 * needed (nobody can reach into another device's storage).
 */
export function removeRecentRoom(id: string): Promise<void> {
  return pruneRecentRoom(id);
}
