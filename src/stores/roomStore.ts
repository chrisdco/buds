import { create } from "zustand";

import type {
  DestRow,
  DbChangePayload,
  RoomRow,
  SnapshotPayload,
} from "@/types/contracts";

export type ConnectionState = "idle" | "connecting" | "connected" | "reconnecting";
export type ExitReason = "ended" | "kicked" | "not_member" | null;

interface RoomState {
  room: RoomRow | null;
  myMemberId: string | null;
  destRoom: DestRow | null;
  destByMember: Record<string, DestRow>;
  connection: ConnectionState;
  /** When `connection` last changed (ms). */
  connectionSince: number;
  /** When this device last got its own position out (broadcast or last_seen), ms. */
  lastSentAtMs: number | null;
  markSent: (atMs: number) => void;
  exitReason: ExitReason;
  /** Room this device asked to end: its own "ended" needs no alert. */
  endingRoomId: string | null;
  setEnding: (roomId: string | null) => void;
  setRoom: (room: RoomRow) => void;
  applySnapshot: (snap: SnapshotPayload, myUserId: string | null) => void;
  applyDestChange: (
    operation: DbChangePayload<DestRow>["operation"],
    record: DestRow | null,
    oldRecord: DestRow | null,
  ) => void;
  setConnection: (c: ConnectionState) => void;
  setExitReason: (r: ExitReason) => void;
  reset: () => void;
}

export const useRoomStore = create<RoomState>()((set, get) => ({
  room: null,
  myMemberId: null,
  destRoom: null,
  destByMember: {},
  connection: "idle",
  connectionSince: 0,
  lastSentAtMs: null,
  exitReason: null,
  endingRoomId: null,

  setEnding: (endingRoomId) => set({ endingRoomId }),

  setRoom: (room) => {
    set({ room });
    if (room.status === "ended") set({ exitReason: "ended" });
  },

  applySnapshot: (snap, myUserId) => {
    const destByMember: Record<string, DestRow> = {};
    let destRoom: DestRow | null = null;
    for (const d of snap.destinations) {
      if (d.member_id) destByMember[d.member_id] = d;
      else destRoom = d;
    }
    const isNewRoom = get().room?.id !== snap.room.id;
    set({
      room: snap.room,
      destRoom,
      destByMember,
      // Clear (not retain) when the snapshot doesn't include me — e.g. after
      // a kick — so a stale member id can't drive destination writes.
      myMemberId: snap.members.find((m) => m.user_id === myUserId)?.id ?? null,
      // A snapshot for a *different* room clears a stale exit reason from the
      // previous room; an ended status always sets it.
      exitReason:
        snap.room.status === "ended" ? "ended" : isNewRoom ? null : get().exitReason,
    });
  },

  applyDestChange: (operation, record, oldRecord) => {
    const target = operation === "DELETE" ? oldRecord : record;
    if (!target) return;
    if (target.member_id) {
      const destByMember = { ...get().destByMember };
      if (operation === "DELETE") delete destByMember[target.member_id];
      else destByMember[target.member_id] = target;
      set({ destByMember });
    } else {
      set({ destRoom: operation === "DELETE" ? null : target });
    }
  },

  setConnection: (connection) => {
    if (get().connection !== connection) set({ connection, connectionSince: Date.now() });
  },
  markSent: (lastSentAtMs) => set({ lastSentAtMs }),
  setExitReason: (exitReason) => set({ exitReason }),

  reset: () =>
    set({
      room: null,
      myMemberId: null,
      destRoom: null,
      destByMember: {},
      connection: "idle",
      connectionSince: 0,
      lastSentAtMs: null,
      exitReason: null,
      endingRoomId: null,
    }),
}));
