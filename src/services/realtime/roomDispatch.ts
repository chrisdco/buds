import { AppState } from "react-native";

import { isHelpKind, statusLabel } from "@/features/room/statuses";
import { eventState } from "@/features/event/itinerary";
import { resumeAfterLeg } from "@/features/event/legPause";
import { roomStop } from "@/modes/stop";
import { handleWatchEvt } from "@/features/room/watchInbound";
import { handleTalkEvt } from "@/features/talk/inbound";
import { recordRoomChange } from "@/lib/activeRoom";
import { serverOffsetMs } from "@/lib/time";
import { announce } from "@/services/announce";
import { notifyAlert } from "@/services/notifications";
import { speakAlert } from "@/services/voice";
import type { ControlEvent, PeerEvent } from "@/services/realtime/transport";
import { useFacesStore } from "@/stores/facesStore";
import { useMembersStore } from "@/stores/membersStore";
import { useRecentsStore } from "@/stores/recentsStore";
import { useRoomStore } from "@/stores/roomStore";
import { useSessionStore } from "@/stores/sessionStore";
import type {
  DbChangePayload,
  DestRow,
  LocTick,
  MemberRow,
  PresenceMeta,
  RoomEvt,
  RoomRow,
} from "@/types/contracts";
import { PROTOCOL_VERSION } from "@/types/contracts";

// Transport-agnostic inbound handling: every payload a transport delivers is
// untrusted (peers are other people's phones), so each is shape-guarded and
// version-checked here before it touches a store. Nothing in this module
// knows how the bytes arrived.

/**
 * True when a peer payload speaks a protocol version we can parse. Absent
 * means a pre-versioning build (= v1); a higher version is a breaking change
 * we'd misread, so it's dropped.
 */
export function isSupportedVersion(payload: { v?: unknown }): boolean {
  const v = payload.v;
  if (v === undefined) return true;
  return typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= PROTOCOL_VERSION;
}

function isObject(p: unknown): p is Record<string, unknown> {
  return typeof p === "object" && p !== null;
}

function handleLoc(payload: unknown): void {
  if (!isObject(payload)) return;
  const tick = payload as unknown as LocTick;
  // Shape-guard: a malformed peer broadcast must not crash the map.
  if (
    typeof tick.u !== "string" ||
    !isSupportedVersion(tick) ||
    !Number.isFinite(tick.la) ||
    !Number.isFinite(tick.ln)
  ) {
    return;
  }
  useMembersStore.getState().applyTick(tick);
}

function handleEvt(payload: unknown): void {
  if (!isObject(payload)) return;
  const evt = payload as unknown as RoomEvt;
  // Arrivals are announced via the alert engine off persisted arrived_at
  // (member_change path) — only transient, non-DB events surface here.
  if (typeof evt.u !== "string" || !isSupportedVersion(evt)) return;
  if (evt.k === "watch_ask" || evt.k === "watch_ok" || evt.k === "watch_no") {
    if (evt.u !== useSessionStore.getState().userId) handleWatchEvt(evt);
    return;
  }
  if (evt.k === "talk" || evt.k === "talking") {
    handleTalkEvt(payload);
    return;
  }
  if (evt.k === "face") {
    if (useMembersStore.getState().members[evt.u]) useFacesStore.getState().changed(evt.u);
    return;
  }
  // Unknown kinds (incl. legacy forgeable "sos" broadcasts) are dropped.
  if (evt.k !== "deviated" && evt.k !== "rejoined" && evt.k !== "arrived") return;
  if (evt.u === useSessionStore.getState().userId) return;
  const name = useMembersStore.getState().members[evt.u]?.name ?? "A bud";
  if (evt.k === "deviated") {
    announce({
      id: `evt-dev-${evt.u}-${evt.t}`,
      severity: "info",
      title: `${name} took a detour`,
      body: `${Math.round(evt.offM)} m off route`,
    });
  } else if (evt.k === "rejoined") {
    announce({ id: `evt-rejoin-${evt.u}-${evt.t}`, severity: "info", title: `${name} reconnected` });
  }
}

function handleMemberChange(payload: DbChangePayload<MemberRow>): void {
  const record = payload.record;
  if (!record) return;
  const myUserId = useSessionStore.getState().userId;
  if (record.user_id === myUserId && record.kicked) {
    useRoomStore.getState().setExitReason("kicked");
    return;
  }
  const prevSos = useMembersStore.getState().sosByUser[record.user_id];
  const prevStatusAt = useMembersStore.getState().members[record.user_id]?.status?.atMs;
  useMembersStore.getState().applyMemberRow(record);
  // A new quick status from someone else (server-stamped by set_status(), so
  // its sender is the row's user_id). Toast in the foreground, a calm
  // notification in the background. Clearing says nothing.
  const status = useMembersStore.getState().members[record.user_id]?.status;
  // Fresh only: a row first seen here may carry an old status.
  const fresh = status != null && Date.now() + serverOffsetMs() - status.atMs < 2 * 60_000;
  if (status && fresh && status.atMs !== prevStatusAt && record.user_id !== myUserId) {
    const who = record.display_name || "A bud";
    const alert = {
      id: `status-${record.user_id}-${status.atMs}`,
      severity: "info" as const,
      title: `${who}: ${statusLabel(status)}`,
    };
    announce(
      { ...alert, body: isHelpKind(status.k) ? "Open Buds to see where they are." : "From your trip on Buds." },
      alert,
    );
  }
  const nextSos = useMembersStore.getState().sosByUser[record.user_id];
  // A newly raised (or re-raised) SOS from someone else. The sender id is
  // the row's user_id, written by set_sos() as auth.uid() — not peer-supplied.
  if (nextSos != null && nextSos !== prevSos && record.user_id !== myUserId) {
    // Safety overrides preference gating: a backgrounded member must get the
    // OS notification, like "other" (internal errors) in the engine path.
    // Foreground members see the persistent banner instead.
    // The server pushes the same SOS under the same id (migration 0022), so
    // a phone that gets both shows one.
    const alert = {
      id: `sos-${record.user_id}-${nextSos}`,
      severity: "warn" as const,
      title: `SOS — ${record.display_name || "A bud"} needs help`,
      body: "Tap to open Buds and see their live location.",
    };
    speakAlert(alert);
    if (AppState.currentState !== "active") void notifyAlert(alert);
  }
}

export function dispatchPeer(event: PeerEvent, payload: unknown): void {
  if (event === "loc") handleLoc(payload);
  else handleEvt(payload);
}

export function dispatchControl(event: ControlEvent, payload: unknown): void {
  // Control payloads come from our own DB triggers, not peers — still
  // guarded, since a malformed one must not take the room down.
  if (!isObject(payload)) return;
  if (event === "room_change") {
    const record = (payload as unknown as DbChangePayload<RoomRow>).record;
    if (record) {
      const prevRoom = useRoomStore.getState().room;
      const before = roomStop(prevRoom);
      useRoomStore.getState().setRoom(record);
      void recordRoomChange(record).then((changed) => {
        if (changed) void useRecentsStore.getState().refresh();
      });
      announceStop(before, roomStop(record), record);
      announceNextLeg(prevRoom, record);
    }
  } else if (event === "member_change") {
    handleMemberChange(payload as unknown as DbChangePayload<MemberRow>);
  } else {
    const p = payload as unknown as DbChangePayload<DestRow>;
    useRoomStore.getState().applyDestChange(p.operation, p.record, p.old_record);
  }
}

/**
 * A regroup stop set or cleared by someone else (set_stop() stamps who):
 * a toast in the foreground, a notification in the background. The one
 * who set it already knows.
 */
function announceStop(
  before: ReturnType<typeof roomStop>,
  after: ReturnType<typeof roomStop>,
  room: RoomRow,
): void {
  const myUserId = useSessionStore.getState().userId;
  let id: string;
  let title: string;
  let body: string;
  if (after && (!before || before.atMs !== after.atMs)) {
    if (after.by === myUserId) return;
    // Fresh only: a stop first seen on (re)connect isn't news.
    if (Date.now() + serverOffsetMs() - after.atMs > 2 * 60_000) return;
    id = `stop-${after.atMs}`;
    title = `Regroup at ${after.label}`;
    body = "Your route now goes there first.";
  } else if (before && !after) {
    if (room.host_id === myUserId || (room.mode === "leader" && room.leader_id === myUserId)) return;
    id = `stop-clear-${before.atMs}`;
    title = "Continue to the destination";
    body = "The regroup stop is done.";
  } else {
    return;
  }
  announce({ id, severity: "info", title, body }, { id, severity: "info", title });
}

/** An event moved on to its next stop: everyone hears where to now. */
function announceNextLeg(prev: RoomRow | null, room: RoomRow): void {
  // Only a change seen live: a first snapshot isn't news.
  if (!prev || prev.id !== room.id) return;
  const before = eventState(prev);
  const after = eventState(room);
  if (!before || !after?.current || after.idx === before.idx) return;
  const resumed = resumeAfterLeg(room.id, after.idx);
  const id = `event-leg-${room.id}-${after.idx}`;
  const title = `Next stop: ${after.current.label}`;
  announce(
    {
      id,
      severity: "info",
      title,
      body: resumed
        ? "Sharing is back on. Open Buds to head there."
        : "Your route has moved on. Open Buds to head there.",
    },
    { id, severity: "info", title: resumed ? `${title}. Sharing is back on` : title },
  );
}

export function dispatchPresence(state: Record<string, PresenceMeta[]>): void {
  useMembersStore.getState().syncPresence(state);
}
