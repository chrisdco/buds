import { AppState, Platform } from "react-native";

import { resetTalk } from "@/features/talk/inbound";
import { recordRoomVisit } from "@/lib/activeRoom";
import { serverNowMs, setServerNowMs } from "@/lib/time";
import { myTravel, useTravelStore } from "@/lib/travel";
import { isPausedByBattery } from "@/services/location/battery";
import { hasLocationPermission } from "@/services/location/permissions";
import { roomsRpc } from "@/services/rpc/rooms";
import {
  dispatchControl,
  dispatchPeer,
  dispatchPresence,
} from "@/services/realtime/roomDispatch";
import { createSupabaseTransport } from "@/services/realtime/supabaseTransport";
import type { RoomTransport, RoomTransportFactory } from "@/services/realtime/transport";
import { useMembersStore } from "@/stores/membersStore";
import { useRecentsStore } from "@/stores/recentsStore";
import { useRoomStore } from "@/stores/roomStore";
import { useRouteStore } from "@/stores/routeStore";
import { useSessionStore } from "@/stores/sessionStore";
import { useUiStore } from "@/stores/uiStore";
import { useWatchStore } from "@/stores/watchStore";
import type { LocTick, MemberLive, PresenceMeta, RoomEvt } from "@/types/contracts";
import { PROTOCOL_VERSION } from "@/types/contracts";

export { isSupportedVersion } from "@/services/realtime/roomDispatch";

// Room connection lifecycle, on top of a RoomTransport (see transport.ts):
// connect/disconnect, connection state, snapshot refresh on every (re)join,
// presence re-tracking, and the outbound API (version-stamped). Inbound
// payloads go to roomDispatch. Nothing here knows which backend carries
// the bytes.

let transport: RoomTransport | null = null;
let transportFactory: RoomTransportFactory = createSupabaseTransport;
let currentRoomId: string | null = null;
let appStateSub: { remove: () => void } | null = null;
let quietTimer: ReturnType<typeof setInterval> | null = null;
// Bumped on every connect/disconnect. Async steps (open, snapshot fetch)
// compare their captured generation against this and bail: leaving a room
// mid-connect must not resurrect a connection for it or write its snapshot
// into the next room. (Transports also go silent after close().)
let generation = 0;

/** Selects the backend for subsequent connects (tests; R3 edge transport). */
export function setRoomTransportFactory(factory: RoomTransportFactory): void {
  transportFactory = factory;
}

// Android may pause Buds with the screen off: the group's "Ready to go?"
// list says so before it happens. Asked on connect and on every return.
// Null until it is known: the others then see "can't check", never a false "fine".
let phoneMayPause: boolean | null = null;

async function sharingMayStop(): Promise<boolean> {
  if (!useSessionStore.getState().backgroundSharing) return true;
  // Android shares with the screen off on "While using the app"; iOS needs "Always".
  if (Platform.OS === "ios") return !(await hasLocationPermission("background"));
  return isPausedByBattery();
}

function checkPhoneMayPause(gen: number): void {
  void sharingMayStop().then((risk) => {
    if (gen !== generation || risk === phoneMayPause) return;
    phoneMayPause = risk;
    retrackPresence();
  });
}

/** After the battery question or the screen-off switch: did the answer change anything? */
export function recheckPhone(): void {
  checkPhoneMayPause(generation);
}

/** Tell the others again after something in presenceMeta changed. */
export function retrackPresence(): void {
  if (isRoomChannelLive()) transport?.track(presenceMeta());
}

function presenceMeta(): PresenceMeta {
  const session = useSessionStore.getState();
  const me = session.userId
    ? useMembersStore.getState().members[session.userId]
    : undefined;
  return {
    v: PROTOCOL_VERSION,
    name: session.displayName || "Anonymous",
    role: me?.role ?? "traveler",
    sharing: me?.sharing ?? true,
    appState: AppState.currentState === "active" ? "fg" : "bg",
    dev: session.deviceId,
    go: myTravel(currentRoomId),
    ...(phoneMayPause != null ? { risk: phoneMayPause } : null),
  };
}

// A phone that lost its live connection keeps saving its position on the
// server (update_last_seen), and those saves are not broadcast. So when
// someone who should be sharing goes quiet, look the saved position up.
const QUIET_CHECK_MS = 10_000;
/** Heartbeats come every 30-40 s, so this is really quiet. */
export const QUIET_AFTER_MS = 75_000;
const LOOKUP_EVERY_MS = 30_000;
/** Quiet this long: likely off or out of battery, so look less often. */
const LONG_QUIET_MS = 10 * 60_000;
const LONG_LOOKUP_EVERY_MS = 2 * 60_000;

/** Pure: how long to leave between lookups now, or null when nobody is quiet. */
export function lookupEveryMs(members: MemberLive[], selfId: string | null, nowMs: number): number | null {
  const quiet = members
    .filter((m) => m.userId !== selfId && m.role === "traveler" && m.sharing && !m.arrivedAt)
    .map((m) => (m.pos ? nowMs - m.pos.atMs : LONG_QUIET_MS - 1))
    .filter((age) => age > QUIET_AFTER_MS);
  if (quiet.length === 0) return null;
  return quiet.some((age) => age < LONG_QUIET_MS) ? LOOKUP_EVERY_MS : LONG_LOOKUP_EVERY_MS;
}

function startQuietLookup(roomId: string, gen: number): ReturnType<typeof setInterval> {
  let lastMs = 0;
  let busy = false;
  return setInterval(() => {
    if (busy || AppState.currentState !== "active") return;
    // A dropped connection fetches a full snapshot by itself on return.
    if (useRoomStore.getState().connection !== "connected") return;
    const now = Date.now();
    const every = lookupEveryMs(
      Object.values(useMembersStore.getState().members),
      useSessionStore.getState().userId,
      now,
    );
    if (every == null || now - lastMs < every) return;
    lastMs = now;
    busy = true;
    void roomsRpc
      .getRoomSnapshot(roomId)
      .then((r) => {
        if (r.ok && gen === generation) useMembersStore.getState().applySnapshot(r.members);
      })
      .catch(() => {})
      .finally(() => {
        busy = false;
      });
  }, QUIET_CHECK_MS);
}

async function refreshSnapshot(roomId: string, gen: number): Promise<void> {
  const result = await roomsRpc.getRoomSnapshot(roomId);
  if (gen !== generation) return; // left (or switched rooms) mid-fetch
  if (!result.ok) {
    if (result.error === "not_member") {
      useRoomStore.getState().setExitReason("not_member");
    } else if (result.error === "room_ended") {
      useRoomStore.getState().setExitReason("ended");
    } else if (result.error === "kicked") {
      useRoomStore.getState().setExitReason("kicked");
    } else {
      // Transient (network/auth) failure: show reconnecting, keep the last
      // snapshot so the map doesn't blank on a blip.
      useRoomStore.getState().setConnection("reconnecting");
    }
    return;
  }
  setServerNowMs(result.server_now_ms);
  useRoomStore.getState().applySnapshot(result, useSessionStore.getState().userId);
  useMembersStore.getState().applySnapshot(result.members);
  void recordRoomVisit(result, useSessionStore.getState().userId).then(() =>
    useRecentsStore.getState().refresh(),
  );
}

export async function connectRoomChannel(roomId: string): Promise<void> {
  await disconnectRoomChannel();
  const gen = ++generation;
  currentRoomId = roomId;
  // disconnectRoomChannel() resets the stores, but clear explicitly so a
  // stale exit reason can never eject the new room if reset semantics change.
  useRoomStore.getState().setExitReason(null);
  useRoomStore.getState().setConnection("connecting");

  const t = transportFactory();
  transport = t;
  const userId = useSessionStore.getState().userId;

  // open() can reject (expired session, offline) — surface reconnecting
  // instead of leaving the pipeline stuck at "connecting" via an unhandled
  // rejection (callers invoke this fire-and-forget).
  try {
    await t.open(roomId, userId ?? "anonymous", {
      onPeer: dispatchPeer,
      onControl: dispatchControl,
      onPresence: (state) => {
        if (gen === generation) dispatchPresence(state);
      },
      onStatus: (status) => {
        if (gen !== generation) return;
        if (status === "connected") {
          const wasReconnecting = useRoomStore.getState().connection === "reconnecting";
          useRoomStore.getState().setConnection("connected");
          t.track(presenceMeta());
          void refreshSnapshot(roomId, gen).catch(() => {});
          if (wasReconnecting && userId) {
            sendEvt({ k: "rejoined", u: userId, t: serverNowMs() });
          }
          onReconnected?.();
        } else {
          useRoomStore.getState().setConnection("reconnecting");
        }
      },
    });
  } catch {
    if (gen === generation) useRoomStore.getState().setConnection("reconnecting");
    return;
  }
  if (gen !== generation) return; // disconnected (or reconnected) during open

  // Presence meta changes on app-state transitions only (not per tick).
  appStateSub = AppState.addEventListener("change", () => {
    if (gen !== generation) return;
    t.track(presenceMeta());
    if (AppState.currentState === "active") checkPhoneMayPause(gen);
  });
  const travelSub = useTravelStore.subscribe(retrackPresence);
  const appSub = appStateSub;
  appStateSub = {
    remove: () => {
      appSub.remove();
      travelSub();
    },
  };
  checkPhoneMayPause(gen);
  quietTimer = startQuietLookup(roomId, gen);
}

let onReconnected: (() => void) | null = null;

/** Runs after every successful rejoin (the publisher re-sends its latest position). */
export function setReconnectedHook(hook: (() => void) | null): void {
  onReconnected = hook;
}

export function sendLoc(tick: LocTick): void {
  transport?.send("loc", { ...tick, v: PROTOCOL_VERSION });
}

export function sendEvt(evt: RoomEvt): void {
  transport?.send("evt", { ...evt, v: PROTOCOL_VERSION });
}

/**
 * True only when a broadcast 'loc' tick will actually reach peers. Drives the
 * publisher's broadcast-vs-HTTPS lane decision. More reliable than the
 * roomStore connection flag, which is set from the status callback and can
 * lag the real socket when the app is backgrounded.
 */
export function isRoomChannelLive(): boolean {
  return transport?.isLive() ?? false;
}

export function activeRoomId(): string | null {
  return currentRoomId;
}

export async function disconnectRoomChannel(): Promise<void> {
  generation++;
  appStateSub?.remove();
  appStateSub = null;
  if (quietTimer) clearInterval(quietTimer);
  quietTimer = null;
  currentRoomId = null;
  const t = transport;
  transport = null;
  // Reset first: if teardown hangs or fails (dead socket), stale room state
  // must still not leak into the next room.
  useRoomStore.getState().reset();
  useMembersStore.getState().reset();
  useRouteStore.getState().reset();
  useUiStore.getState().reset();
  useWatchStore.getState().reset();
  resetTalk();
  if (t) await t.close();
}
