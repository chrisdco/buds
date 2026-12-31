import type { MemberStatus, StatusRow } from "@/features/room/statuses";
import type { Travel } from "@/lib/travel";

// Shared contracts: database row shapes, realtime payloads, and client state.
// Realtime payload keys are deliberately compact — every byte fans out to up
// to 9 other participants.

export type RoomMode = "solo" | "converge" | "multitrack" | "leader" | "formation";
// "viewer": watches in a browser (web viewer, migration 0017). Kept out of
// the members map: never on the map, never in the list or counts.
export type MemberRole = "traveler" | "spectator" | "viewer";

export interface RoomSettings {
  formation_radius_m?: number;
  separation_alert_m?: number;
  arrival_radius_m?: number;
  /** Remote-tweakable throttle floor; lets the host degrade send cadence without an app release. */
  min_send_interval_ms?: number;
  /** Share until I get home: the room ends when the host reaches their own destination (0014). */
  stop_on_arrival?: boolean;
  /** Let people watch in a browser at /watch/CODE (0017). Off by default. */
  web_view?: boolean;
  /** Friends can join and share from a browser at /trip/CODE (0024). On for new trips; missing means off. */
  web_join?: boolean;
  /** Trip icon the host picked (lib/tripEmoji); null or missing: the trip type's icon. */
  emoji?: string | null;
}

export interface RoomRow {
  id: string;
  code: string;
  name: string;
  mode: RoomMode;
  host_id: string;
  leader_id: string | null;
  traveler_limit: number;
  locked: boolean;
  status: "active" | "ended";
  settings: RoomSettings;
  expires_at: string | null;
  created_at: string;
  ended_at: string | null;
  /** Regroup stop, set by set_stop() (0018); parsed by modes/stop.ts.
  Optional so payloads from before the migration still parse. */
  stop?: unknown;
  /** Event rooms (0019): "event" has an itinerary; parsed by features/event. */
  kind?: "trip" | "event";
  itinerary?: unknown;
  current_stop_idx?: number | null;
  /** Event cars (E3, 0021): [{id, name}]. */
  cars?: unknown;
}

export interface MemberRow {
  id: string;
  room_id: string;
  user_id: string;
  display_name: string;
  role: MemberRole;
  sharing: boolean;
  arrived_at: string | null;
  last_lat: number | null;
  last_lng: number | null;
  last_heading: number | null;
  last_speed: number | null;
  last_seen_at: string | null;
  joined_at: string;
  left_at: string | null;
  kicked: boolean;
  // Server-stamped by set_sos() as auth.uid(): the only source of SOS truth.
  // Optional so payloads from before migration 0009 still parse.
  sos_at?: string | null;
  // Quick status, written only by set_status() (migration 0016). Optional
  // so older payloads still parse.
  status?: StatusRow | null;
  /** Co-host of an event room (0019). Optional for older payloads. */
  is_cohost?: boolean;
  /** Joined from a browser (0024): shares only while their page is open. */
  via_web?: boolean;
  car_id?: string | null;
  car_role?: string | null;
}

export interface DestRow {
  id: string;
  room_id: string;
  member_id: string | null; // null => room-level destination
  label: string;
  lat: number;
  lng: number;
  created_by: string;
  created_at: string;
}

// --------------------------------------------------------------------------
// Realtime payloads (broadcast events on the "room:<uuid>" channel)
// --------------------------------------------------------------------------

/** Broadcast event 'loc' — sent by travelers only, never persisted. */
/**
 * Peer-to-peer wire version, stamped on every outgoing broadcast and
 * presence payload. Additive changes (new optional fields, new evt kinds)
 * keep the version — receivers ignore what they don't know. Bump only for a
 * breaking change; older receivers then drop the newer payloads instead of
 * misreading them. Absent = 1 (builds from before versioning).
 */
export const PROTOCOL_VERSION = 1;

export interface LocTick {
  v?: number; // protocol version (see PROTOCOL_VERSION)
  u: string; // user_id
  t: number; // skew-corrected epoch ms
  la: number; // lat, rounded to 5 decimals (~1m)
  ln: number; // lng
  h?: number; // heading deg
  s?: number; // speed m/s
  a?: number; // accuracy m
  st: "mv" | "st"; // moving | stationary (sender-computed)
}

/** Where an arrival watch points: the asker's own spot, or their saved Home/Work. */
export type WatchPlaceKind = "me" | "home" | "work";

/** Broadcast event 'evt' — low-frequency, self-reported room events. */
export type RoomEvt = { v?: number } & (
  | { k: "arrived"; u: string; t: number }
  | { k: "deviated"; u: string; t: number; offM: number }
  | { k: "rejoined"; u: string; t: number }
  // "Tell me when they arrive": u asks `to` for one alert when they reach a
  // place of u's (pk: their own spot or a saved place); `to` answers yes/no.
  // Ephemeral: nothing is stored, and older builds drop these kinds. The
  // place's coordinates never travel: broadcasts reach the whole room, and
  // only the asker's phone needs them (it does the watching).
  | { k: "watch_ask"; u: string; t: number; to: string; id: string; pk: WatchPlaceKind }
  | { k: "watch_ok"; u: string; t: number; to: string; id: string }
  | { k: "watch_no"; u: string; t: number; to: string; id: string }
  // Hold to talk (features/talk): the whole recording in one message, m4a as
  // base64, at most 15 s. "talking" only drives "Asha is talking…".
  | { k: "talk"; u: string; t: number; id: string; ms: number; d: string }
  | { k: "talking"; u: string; t: number; on: boolean }
  // Changed their face (stores/facesStore): go and ask for it. Only a nudge,
  // the face itself comes from the server.
  | { k: "face"; u: string; t: number }
  // SOS is NOT an evt: a peer-written sender id is forgeable. It travels as
  // room_members.sos_at via set_sos() + the member_change broadcast. Any
  // legacy { k: "sos" } broadcast is dropped as an unknown kind.
);

/** Presence meta — tracked once per connection, updated only on state transitions. */
export interface PresenceMeta {
  // Stamped but never filtered on: dropping a peer's presence would hide
  // them entirely, so presence changes must stay additive.
  v?: number;
  name: string;
  role: MemberRole;
  sharing: boolean;
  appState: "fg" | "bg";
  dev: string; // device instance id, disambiguates one account on two devices
  /** How they travel. Missing (older builds) reads as a car. */
  go?: Travel;
  /** Their phone may pause Buds with the screen off (battery saving, or screen-off sharing is off). Missing: not known. */
  risk?: boolean;
}

/** Payload shape produced by realtime.broadcast_changes() triggers. */
export interface DbChangePayload<T> {
  id?: string;
  operation: "INSERT" | "UPDATE" | "DELETE";
  schema: string;
  table: string;
  record: T | null;
  old_record: T | null;
}

// --------------------------------------------------------------------------
// RPC results
// --------------------------------------------------------------------------

export type RpcError =
  | "not_authenticated"
  | "bad_code"
  | "bad_mode"
  | "bad_role"
  | "bad_name"
  | "bad_display_name"
  | "bad_limit"
  | "bad_expiry"
  | "bad_destination"
  | "room_full"
  | "room_locked"
  | "room_ended"
  | "kicked"
  | "not_member"
  | "not_host"
  | "forbidden"
  | "no_shared_room"
  | "not_bud"
  | "already_member"
  | "rate_limited"
  // Trip photos (0023).
  | "photos_off"
  | "album_closed"
  | "album_full"
  | "too_many_mine"
  | "not_found"
  | "not_uploaded"
  | "invalid"
  // Regroup and event rooms (0018, 0019).
  | "bad_stop"
  | "not_allowed"
  | "too_many_stops"
  | "stale"
  | "bad_token"
  | "no_next_stop"
  | "too_many_cars"
  | "bad_car"
  | "network";

/** A bud saved on the server: someone you've shared a room with. */
export interface BudRef {
  user_id: string;
  name: string;
}

/** An invite into a live room, from one of the people who added you. */
export interface RoomInvite {
  id: string;
  from_id: string;
  from_name: string;
  room_id: string;
  room_name: string;
  code: string;
  mode: RoomMode;
  created_at: string;
}

export type RpcResult<T = unknown> =
  | ({ ok: true } & T)
  | { ok: false; error: RpcError; message?: string };

/** trip_album: what you may see of a trip's photos (0023). */
export interface TripAlbumPayload {
  /** When it goes; null while the trip is on. */
  until: string | null;
  open: boolean;
  host: boolean;
  mine_max: number;
  photos: { id: string; user_id: string; by: string; w: number; h: number; at: string }[];
}

export interface SnapshotPayload {
  room: RoomRow;
  members: MemberRow[];
  destinations: DestRow[];
  server_now_ms: number;
}

// --------------------------------------------------------------------------
// Client-side live state
// --------------------------------------------------------------------------

/** One maneuver (OSRM vocabulary: type "turn"/"arrive"/..., modifier "left"/...). */
export interface RouteStep {
  type: string;
  modifier?: string;
  /** Road you're on after the maneuver ("" when unnamed). */
  name: string;
  /** Where the maneuver happens, [lng, lat]. */
  location: [number, number];
}

export interface RouteResult {
  coords: [number, number][]; // GeoJSON lnglat order
  distanceM: number;
  durationS: number;
  /** Turn-by-turn maneuvers when the provider gave them (in-app navigation). */
  steps?: RouteStep[];
  source: "ors" | "osrm" | "straightline";
  fetchedAt: number;
}

export interface LivePosition {
  lat: number;
  lng: number;
  heading?: number;
  speed?: number;
  accuracy?: number;
  atMs: number;
  source: "tick" | "last_seen";
}

export type PresenceState = "moving" | "stationary" | "reconnecting" | "offline" | "arrived";

/** Merged truth for one participant: DB row + latest tick + channel presence. */
export interface MemberLive {
  userId: string;
  memberId: string;
  name: string;
  role: MemberRole;
  sharing: boolean;
  arrivedAt: string | null;
  online: boolean;
  appState?: "fg" | "bg";
  moving: boolean;
  pos?: LivePosition;
  /** Quick status as set (expiry is checked where it's read). */
  status?: MemberStatus | null;
  /** Co-host: manages the itinerary with the host (event rooms). */
  isCohost?: boolean;
  /** Joined from a browser: shares only while their page is open. */
  viaWeb?: boolean;
  /** Event car (E3) and whether I drive it. */
  carId?: string | null;
  carRole?: "driver" | "passenger" | null;
  /** How they travel, last heard from their phone. */
  go?: Travel;
  /** Their phone may pause Buds with the screen off; undefined when it hasn't said. */
  risk?: boolean;
}
