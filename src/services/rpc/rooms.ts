import { supabase } from "@/lib/supabaseClient";
import type { StatusDraft } from "@/features/room/statuses";
import type {
  BudRef,
  DestRow,
  MemberRole,
  MemberRow,
  RoomInvite,
  RoomMode,
  RoomRow,
  RoomSettings,
  RpcResult,
  SnapshotPayload,
  TripAlbumPayload,
} from "@/types/contracts";
import type { Database, Json } from "@/types/supabase";

type RpcName = keyof Database["public"]["Functions"];

// Result shapes per RPC, in one place: call sites no longer repeat (or drift
// from) the payload type, and adding an RPC forces a conscious entry here.
interface RpcResults {
  create_room: RoomAndMember;
  join_room: RoomAndMember;
  set_mode: { room: RoomRow };
  set_destination: { destination: DestRow };
  mark_arrived: { member?: MemberRow; already?: boolean };
  set_sos: { member: MemberRow };
  set_status: { member: MemberRow };
  get_room_snapshot: SnapshotPayload;
  add_bud: { bud: BudRef };
  list_buds: { buds: BudRef[] };
  my_invites: { invites: RoomInvite[] };
  trip_album: TripAlbumPayload;
  add_trip_photo: { ready: boolean };
  get_faces: { faces: { id: string; v: number; face: string | null; photo: string | null }[] };
}

/**
 * RoomSettings is all-optional JSON-safe data; the cast bridges its missing
 * index signature at the PostgREST boundary (kept out of contracts.ts so
 * object literals there keep full typo checking).
 */
function settingsJson(s: RoomSettings | undefined | null): Json | undefined {
  return (s ?? undefined) as unknown as Json | undefined;
}

// All server mutations go through SECURITY DEFINER RPCs that return
// { ok: true, ... } | { ok: false, error } — see supabase/migrations/0002_rpcs.sql.
// Function names AND args are checked against the generated schema, so a
// migration that renames/reshapes an RPC breaks the build here, not on-device.
async function call<Fn extends RpcName>(
  fn: Fn,
  args: Database["public"]["Functions"][Fn]["Args"],
): Promise<RpcResult<Fn extends keyof RpcResults ? RpcResults[Fn] : unknown>> {
  try {
    const { data, error } = await supabase.rpc(fn, args);
    if (error) {
      return { ok: false, error: "network", message: error.message };
    }
    // No body (no backend, a proxy eating it): a failure, never a crash.
    if (data == null) return { ok: false, error: "network", message: "empty response" };
    return data as RpcResult<Fn extends keyof RpcResults ? RpcResults[Fn] : unknown>;
  } catch (e) {
    return {
      ok: false,
      error: "network",
      message: e instanceof Error ? e.message : String(e),
    };
  }
}

export interface RoomAndMember {
  room: RoomRow;
  member: MemberRow;
}

export const roomsRpc = {
  createRoom(args: {
    name: string;
    displayName: string;
    mode?: RoomMode;
    travelerLimit?: number;
    expiresAt?: string | null;
    settings?: RoomSettings;
  }) {
    return call("create_room", {
      p_name: args.name,
      p_display_name: args.displayName,
      p_mode: args.mode ?? "solo",
      p_traveler_limit: args.travelerLimit ?? 10,
      // Omitted => SQL DEFAULT NULL (no expiry); identical to explicit null.
      p_expires_at: args.expiresAt ?? undefined,
      p_settings: settingsJson(args.settings),
    });
  },

  joinRoom(args: { code: string; displayName: string; role?: MemberRole }) {
    return call("join_room", {
      p_code: args.code,
      p_display_name: args.displayName,
      p_role: args.role ?? "traveler",
    });
  },

  leaveRoom(roomId: string) {
    return call("leave_room", { p_room_id: roomId });
  },

  /** Server side of Settings → Delete my data: memberships, positions, empty hosted rooms. */
  addBud(userId: string) {
    return call("add_bud", { p_user_id: userId });
  },

  removeBud(userId: string) {
    return call("remove_bud", { p_user_id: userId });
  },

  listBuds() {
    return call("list_buds", undefined as never);
  },

  inviteBud(roomId: string, userId: string) {
    return call("invite_bud", { p_room_id: roomId, p_user_id: userId });
  },

  myInvites() {
    return call("my_invites", undefined as never);
  },

  dismissInvite(inviteId: string) {
    return call("dismiss_invite", { p_invite_id: inviteId });
  },

  /** Trip photos (0023). */
  tripAlbum(roomId: string) {
    return call("trip_album", { p_room_id: roomId });
  },

  /** Takes a place for a photo; asking again with the same id is the same request. */
  addTripPhoto(roomId: string, id: string, w: number, h: number) {
    return call("add_trip_photo", { p_room_id: roomId, p_id: id, p_w: w, p_h: h });
  },

  /** Both files are up: everyone sees it. */
  finishTripPhoto(id: string) {
    return call("finish_trip_photo", { p_id: id });
  },

  removeTripPhoto(id: string) {
    return call("remove_trip_photo", { p_id: id });
  },

  reportTripPhoto(id: string) {
    return call("report_trip_photo", { p_id: id });
  },

  /** The face you picked: "auto", "initial", a number, or "photo" with a base64 JPEG. */
  saveFace(face: string, photo?: string) {
    return call("save_face", { p_face: face, p_photo: photo });
  },

  /** Other people's faces: only those that differ from the versions passed in. */
  getFaces(have: Record<string, number>) {
    return call("get_faces", { p_have: have });
  },

  /** This phone's push address (services/push.ts). */
  savePushToken(token: string) {
    return call("save_push_token", { p_token: token });
  },

  deleteMyData() {
    return call("delete_my_data", undefined as never);
  },

  endRoom(roomId: string) {
    return call("end_room", { p_room_id: roomId });
  },

  kickMember(roomId: string, userId: string) {
    return call("kick_member", { p_room_id: roomId, p_user_id: userId });
  },

  lockRoom(roomId: string, locked: boolean) {
    return call("lock_room", { p_room_id: roomId, p_locked: locked });
  },

  setMode(roomId: string, mode: RoomMode, settings?: RoomSettings) {
    return call("set_mode", {
      p_room_id: roomId,
      p_mode: mode,
      p_settings: settingsJson(settings),
    });
  },

  /** Regroup stop in front of the destination (host or Convoy leader). */
  setStop(roomId: string, lat: number, lng: number, label: string) {
    return call("set_stop", { p_room_id: roomId, p_lat: lat, p_lng: lng, p_label: label });
  },

  /** Event rooms (0019): turn a fresh room into an event with its first stop. */
  startEvent(roomId: string, stop: { label: string; lat: number; lng: number; at?: string | null }) {
    return call("start_event", {
      p_room_id: roomId,
      p_label: stop.label,
      p_lat: stop.lat,
      p_lng: stop.lng,
      p_at: stop.at ?? undefined,
    });
  },

  addEventStop(roomId: string, stop: { label: string; lat: number; lng: number; at?: string | null }) {
    return call("add_event_stop", {
      p_room_id: roomId,
      p_label: stop.label,
      p_lat: stop.lat,
      p_lng: stop.lng,
      p_at: stop.at ?? undefined,
    });
  },

  /** Planned time for a stop (E2); null clears it. */
  setEventStopTime(roomId: string, idx: number, atIso: string | null) {
    return call("set_event_stop_time", { p_room_id: roomId, p_idx: idx, p_at: atIso ?? undefined });
  },

  removeEventStop(roomId: string, idx: number) {
    return call("remove_event_stop", { p_room_id: roomId, p_idx: idx });
  },

  /** Move everyone on; fromIdx is the stop we see as current (no double skips). */
  nextEventStop(roomId: string, fromIdx: number) {
    return call("next_event_stop", { p_room_id: roomId, p_from_idx: fromIdx });
  },

  /** Event cars (E3). */
  addEventCar(roomId: string, name: string) {
    return call("add_event_car", { p_room_id: roomId, p_name: name });
  },

  removeEventCar(roomId: string, carId: string) {
    return call("remove_event_car", { p_room_id: roomId, p_car_id: carId });
  },

  /** Put someone in a car (null: out of any), driving or not. */
  setMemberCar(roomId: string, userId: string, carId: string | null, driver: boolean) {
    return call("set_member_car", {
      p_room_id: roomId,
      p_user_id: userId,
      p_car_id: carId ?? undefined,
      p_driver: driver,
    });
  },

  setCohost(roomId: string, userId: string, on: boolean) {
    return call("set_cohost", { p_room_id: roomId, p_user_id: userId, p_on: on });
  },

  /** Continue: routes go back to the destination. */
  clearStop(roomId: string) {
    return call("clear_stop", { p_room_id: roomId });
  },

  setLeader(roomId: string, userId: string) {
    return call("set_leader", { p_room_id: roomId, p_user_id: userId });
  },

  setExpiry(roomId: string, expiresAt: string | null) {
    // Null clears the limit; the parameter DEFAULT NULL means omitting the
    // key is identical to passing null — and satisfies the generated type.
    return call("set_expiry", { p_room_id: roomId, p_expires_at: expiresAt ?? undefined });
  },

  setDestination(args: {
    roomId: string;
    lat: number;
    lng: number;
    label?: string;
    memberId?: string | null;
  }) {
    return call("set_destination", {
      p_room_id: args.roomId,
      p_lat: args.lat,
      p_lng: args.lng,
      p_label: args.label ?? "Destination",
      // Room-level destination when omitted (SQL DEFAULT NULL).
      p_member_id: args.memberId ?? undefined,
    });
  },

  clearDestination(roomId: string, memberId?: string | null) {
    return call("clear_destination", {
      p_room_id: roomId,
      p_member_id: memberId ?? undefined,
    });
  },

  markArrived(roomId: string) {
    return call("mark_arrived", {
      p_room_id: roomId,
    });
  },

  setSharing(roomId: string, sharing: boolean) {
    return call("set_sharing", { p_room_id: roomId, p_sharing: sharing });
  },

  /** Raise (re-stamps, extending the TTL) or clear the caller's own SOS. */
  setSos(roomId: string, active: boolean) {
    return call("set_sos", { p_room_id: roomId, p_active: active });
  },

  /** Set (replacing any) or clear (null) the caller's own quick status. */
  setStatus(roomId: string, status: StatusDraft | null) {
    return call("set_status", { p_room_id: roomId, p_status: (status ?? null) as Json });
  },

  updateLastSeen(args: {
    roomId: string;
    lat: number;
    lng: number;
    heading?: number | null;
    speed?: number | null;
  }) {
    return call("update_last_seen", {
      p_room_id: args.roomId,
      p_lat: args.lat,
      p_lng: args.lng,
      p_heading: args.heading ?? undefined,
      p_speed: args.speed ?? undefined,
    });
  },

  getRoomSnapshot(roomId: string) {
    return call("get_room_snapshot", { p_room_id: roomId });
  },
};
