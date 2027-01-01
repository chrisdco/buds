import { create } from "zustand";
import { parseStatus } from "@/features/room/statuses";
import { isTravel, type Travel } from "@/lib/travel";

import type {
  LocTick,
  MemberLive,
  MemberRow,
  PresenceMeta,
  PresenceState,
} from "@/types/contracts";

const TICK_FRESH_MS = 45_000;
const RECONNECTING_WINDOW_MS = 2 * 60_000;
/** Online and sharing, but no position for this long: their dot is frozen. */
export const STALE_POS_MS = 2 * 60_000;

/** "just now", "4 min ago", "1 h 5 min ago", "3 h ago". */
export function formatAgo(deltaMs: number): string {
  const min = Math.floor(deltaMs / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.floor(min / 60);
  const rest = min % 60;
  return h < 3 && rest > 0 ? `${h} h ${rest} min ago` : `${h} h ago`;
}

/**
 * How old a member's shown position is when it's worth saying so: sharing
 * and online but nothing new for STALE_POS_MS (their GPS or upload stalled),
 * or offline. Null when the dot is current.
 */
export function staleAge(m: MemberLive, nowMs: number): number | null {
  const at = m.pos?.atMs;
  if (at == null || m.arrivedAt) return null;
  const age = nowMs - at;
  if (m.online) return m.sharing && age > STALE_POS_MS ? age : null;
  return age;
}
// An uncancelled SOS goes stale rather than haunting the map forever. Long
// enough for a real emergency, short enough that a forgotten one clears
// itself. The sender re-raises to extend (set_sos re-stamps sos_at).
export const SOS_TTL_MS = 30 * 60_000;

type PresenceMap = Record<string, PresenceMeta[]>;

/** What presence says about travel and battery; what was last heard stays while they're away. */
function fromMeta(meta: PresenceMeta | undefined, prev: MemberLive | undefined): { go?: Travel; risk?: boolean } {
  if (!meta) return { go: prev?.go, risk: prev?.risk };
  return { go: isTravel(meta.go) ? meta.go : undefined, risk: meta.risk === true };
}

function fromRow(row: MemberRow, prev: MemberLive | undefined, presence: PresenceMap): MemberLive {
  const dbPos =
    row.last_lat != null && row.last_lng != null
      ? {
          lat: row.last_lat,
          lng: row.last_lng,
          heading: row.last_heading ?? undefined,
          speed: row.last_speed ?? undefined,
          atMs: row.last_seen_at ? Date.parse(row.last_seen_at) : 0,
          source: "last_seen" as const,
        }
      : undefined;

  // A live tick always beats the low-frequency DB recovery snapshot.
  const pos =
    prev?.pos && prev.pos.source === "tick" && (!dbPos || prev.pos.atMs >= dbPos.atMs)
      ? prev.pos
      : dbPos;

  const metas = presence[row.user_id];
  return {
    userId: row.user_id,
    memberId: row.id,
    name: row.display_name,
    role: row.role,
    sharing: row.sharing,
    arrivedAt: row.arrived_at,
    // Presence may have synced before this row existed (snapshot races the
    // channel join): the last known presence state is the truth, not "offline".
    online: metas != null || (prev?.online ?? false),
    appState: metas?.[metas.length - 1]?.appState ?? prev?.appState,
    moving: prev?.moving ?? false,
    pos,
    status: parseStatus(row.status),
    isCohost: row.is_cohost === true,
    viaWeb: row.via_web === true,
    ...fromMeta(metas?.[metas.length - 1], prev),
    carId: row.car_id ?? null,
    carRole: row.car_role === "driver" || row.car_role === "passenger" ? row.car_role : null,
  };
}

export interface BrowserViewer {
  userId: string;
  memberId: string;
  name: string;
}

function toViewer(row: MemberRow): BrowserViewer {
  return { userId: row.user_id, memberId: row.id, name: row.display_name };
}

/** Server-stamped SOS time from a member row, or null (absent/cleared/garbage). */
function sosAtMs(row: MemberRow): number | null {
  if (!row.sos_at) return null;
  const ms = Date.parse(row.sos_at);
  return Number.isFinite(ms) ? ms : null;
}

interface MembersState {
  members: Record<string, MemberLive>;
  /** Active SOS alerts by sender: userId -> server stamp (ms). Mirrors
  room_members.sos_at, so it only changes via snapshot / member rows —
  never from a peer broadcast. Expired by TTL at read time; every viewer
  derives the banner locally. */
  sosByUser: Record<string, number>;
  /** People watching in a browser (role "viewer"), by user id. Never in
  `members`, so the map, list, counts and ETAs can't show them. */
  viewers: Record<string, BrowserViewer>;
  /** Last presence state seen, so members whose rows arrive after a sync
  still start with the right online flag. */
  presence: PresenceMap;
  applySnapshot: (rows: MemberRow[]) => void;
  applyMemberRow: (row: MemberRow) => void;
  applyTick: (tick: LocTick) => void;
  syncPresence: (state: PresenceMap) => void;
  reset: () => void;
}

export const useMembersStore = create<MembersState>()((set, get) => ({
  members: {},
  sosByUser: {},
  viewers: {},
  presence: {},

  applySnapshot: (rows) => {
    const prev = get().members;
    const next: Record<string, MemberLive> = {};
    // A snapshot is the membership and SOS truth: rebuilt, not merged.
    const sos: Record<string, number> = {};
    const viewers: Record<string, BrowserViewer> = {};
    for (const row of rows) {
      if (row.left_at || row.kicked) continue;
      if (row.role === "viewer") {
        viewers[row.user_id] = toViewer(row);
        continue;
      }
      next[row.user_id] = fromRow(row, prev[row.user_id], get().presence);
      const at = sosAtMs(row);
      if (at != null) sos[row.user_id] = at;
    }
    set({ members: next, sosByUser: sos, viewers });
  },

  applyMemberRow: (row) => {
    if (row.role === "viewer" || get().viewers[row.user_id]) {
      const viewers = { ...get().viewers };
      if (row.left_at || row.kicked || row.role !== "viewer") delete viewers[row.user_id];
      else viewers[row.user_id] = toViewer(row);
      set({ viewers });
      if (row.role === "viewer") {
        // A traveler can't turn into a viewer, but never leave one behind.
        if (get().members[row.user_id]) {
          const members = { ...get().members };
          delete members[row.user_id];
          set({ members });
        }
        return;
      }
    }
    const members = { ...get().members };
    const sos = { ...get().sosByUser };
    const at = row.left_at ? null : sosAtMs(row);
    if (row.left_at) {
      delete members[row.user_id];
    } else {
      members[row.user_id] = fromRow(row, members[row.user_id], get().presence);
    }
    if (at != null) sos[row.user_id] = at;
    else delete sos[row.user_id];
    set({ members, sosByUser: sos });
  },

  applyTick: (tick) => {
    const members = get().members;
    const m = members[tick.u];
    // Unknown sender: membership row hasn't arrived yet; the member_change /
    // snapshot path will introduce them.
    if (!m) return;
    if (m.role === "spectator") return; // spectators never broadcast locations
    set({
      members: {
        ...members,
        [tick.u]: {
          ...m,
          moving: tick.st === "mv",
          pos: {
            lat: tick.la,
            lng: tick.ln,
            heading: tick.h,
            speed: tick.s,
            accuracy: tick.a,
            atMs: Date.now(), // receive time — never trust sender clocks for staleness
            source: "tick",
          },
        },
      },
    });
  },

  syncPresence: (state) => {
    // Presence syncs arrive often and usually change nothing: keep member
    // objects (and the map) identical unless someone's presence moved, so
    // every subscriber doesn't re-render the whole room for a no-op.
    const prev = get().members;
    let members: Record<string, MemberLive> | null = null;
    for (const [userId, m] of Object.entries(prev)) {
      const metas = state[userId];
      const meta = metas?.[metas.length - 1];
      const online = metas != null;
      const appState = meta?.appState ?? m.appState;
      const { go, risk } = fromMeta(meta, m);
      if (m.online === online && m.appState === appState && m.go === go && (m.risk ?? false) === (risk ?? false)) continue;
      members ??= { ...prev };
      members[userId] = { ...m, online, appState, go, risk };
    }
    set(members ? { members, presence: state } : { presence: state });
  },

  reset: () => set({ members: {}, sosByUser: {}, viewers: {}, presence: {} }),
}));

/** Fresh, unexpired SOS alerts for the banner; pure so every viewer derives it locally. */
export function activeSos(
  sosByUser: Record<string, number>,
  nowMs: number,
): { userId: string; atMs: number }[] {
  return Object.entries(sosByUser)
    .filter(([, atMs]) => Number.isFinite(atMs) && nowMs - atMs < SOS_TTL_MS)
    .map(([userId, atMs]) => ({ userId, atMs }))
    .sort((a, b) => b.atMs - a.atMs);
}

/**
 * Whether anyone else could be looking at our marker right now: another
 * online member whose app is foreground. Drives the publisher's idle rate —
 * phones in pockets don't need 2.5s ticks, and Supabase bills every
 * recipient. Unknown is treated as watched: an empty roster (cold background
 * start) or an online peer without presence meta never slows us down.
 */
export function hasWatchers(
  members: Record<string, MemberLive>,
  selfId: string,
): boolean {
  const others = Object.values(members).filter((m) => m.userId !== selfId);
  if (others.length === 0) return true;
  return others.some((m) => m.online && m.appState !== "bg");
}

/**
 * A browser guest whose page is closed, behind a locked screen or stopped.
 * That's how a browser works, not a problem on the road, so nobody is alerted
 * about it.
 */
export function isPausedGuest(m: MemberLive): boolean {
  return m.viaWeb === true && !m.arrivedAt && (!m.online || !m.sharing || m.appState === "bg");
}

/** Derives the display presence state; pure so every viewer computes it locally. */
export function presenceOf(m: MemberLive, nowMs: number): PresenceState {
  if (m.arrivedAt) return "arrived";
  if (m.online) {
    if (m.moving && m.pos?.source === "tick" && nowMs - m.pos.atMs < TICK_FRESH_MS) {
      return "moving";
    }
    return "stationary";
  }
  const lastMs = m.pos?.atMs ?? 0;
  return nowMs - lastMs < RECONNECTING_WINDOW_MS ? "reconnecting" : "offline";
}

export function presenceLabel(state: PresenceState, m: MemberLive, nowMs: number): string {
  if (isPausedGuest(m)) {
    const ageMs = m.pos ? nowMs - m.pos.atMs : null;
    return ageMs != null && ageMs >= 60_000 ? `Paused, seen ${formatAgo(ageMs)}` : "Paused";
  }
  switch (state) {
    case "arrived":
      return "Arrived";
    case "moving":
      return "Moving";
    case "stationary": {
      if (!m.sharing) return "Sharing paused";
      const age = staleAge(m, nowMs);
      return age != null ? `Location updated ${formatAgo(age)}` : "Online";
    }
    case "reconnecting":
      return "Reconnecting…";
    case "offline": {
      const lastMs = m.pos?.atMs;
      if (!lastMs) return "Offline";
      const delta = nowMs - lastMs;
      if (delta < 60_000) return "Offline";
      return `Last seen ${formatAgo(delta)}`;
    }
  }
}
