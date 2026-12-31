import { serverNowMs } from "@/lib/time";
import { recordTrackFix } from "@/lib/tripTrack";
import { createJitterFilter, type Fix } from "@/services/location/jitterFilter";
import { buildTick } from "@/services/location/tick";
import { createSendThrottle } from "@/services/location/throttle";
import { isRoomChannelLive, sendLoc, setReconnectedHook } from "@/services/realtime/roomChannel";
import { roomsRpc } from "@/services/rpc/rooms";
import { hasWatchers, useMembersStore } from "@/stores/membersStore";
import { useRoomStore } from "@/stores/roomStore";
import { useSessionStore } from "@/stores/sessionStore";
import type { LocTick } from "@/types/contracts";

// The single owner of the fix -> filter -> throttle -> tick -> publish loop.
// BOTH the foreground watcher and the background TaskManager task feed the
// SAME publisher instance (keyed by room) so jitter/throttle state is shared
// and the two lanes can't double-send. Publish lane is chosen per tick:
// broadcast when the realtime channel is live, else a last_seen HTTPS upsert.

const LAST_SEEN_INTERVAL_MS = 60_000;
/** With no live connection the saved position is all anyone gets: save it more often. */
const LAST_SEEN_ALONE_MS = 20_000;
/** After a failed last_seen write, wait this long before trying again (no signal = no burst). */
const LAST_SEEN_RETRY_MS = 15_000;
/** A save with no answer for this long no longer holds up the next one. */
const LAST_SEEN_STUCK_MS = 45_000;
/** On reconnect, re-send the latest position only if it's this fresh. */
const RESEND_MAX_AGE_MS = 2 * 60_000;
/** Older fixes (a cached last-known position) stay off the recap path. */
const TRACK_MAX_FIX_AGE_MS = 2 * 60_000;

export interface PublishContext {
  userId: string;
  roomId: string;
  /** Background lane forces true; foreground passes a live AppState check. */
  isBackground: () => boolean;
  /**
   * Called when the server reports this user no longer has a live sharing lease
   * on the room (room ended / kicked / left). Lets the headless background task
   * self-terminate the foreground service even while the app is suspended.
   */
  onLeaseLost?: () => void;
}

export interface Publisher {
  /** Returns true if the fix passed filter + throttle and was published. */
  publish(raw: Fix): boolean;
  /** Re-sends the latest position right away (connection just came back). */
  resendLatest(): void;
  reset(): void;
}

export function createPublisher(ctx: PublishContext): Publisher {
  const filter = createJitterFilter();
  const throttle = createSendThrottle({
    floorMs: () => useRoomStore.getState().room?.settings.min_send_interval_ms ?? 0,
    isBackground: ctx.isBackground,
    hasWatchers: () => hasWatchers(useMembersStore.getState().members, ctx.userId),
  });
  // Your own dot keeps its pace when nobody is looking: the map, the turn
  // distance and arrival read it here, and painting it sends nothing.
  const paint = createSendThrottle({ isBackground: ctx.isBackground });
  let lastSeenSentAt = 0;
  let lastSeenFailedAt = 0;
  // One write at a time: on a weak signal a request can outlive several ticks.
  // A request with no answer stops counting after a while: app timers pause
  // in the background, so its own timeout may never fire.
  let lastSeenStartedAt = 0;
  let latest: LocTick | null = null;
  const markSent = () => useRoomStore.getState().markSent(Date.now());

  const upsertLastSeen = (tick: LocTick) => {
    const startedAt = Date.now();
    if (lastSeenStartedAt && startedAt - lastSeenStartedAt < LAST_SEEN_STUCK_MS) return;
    lastSeenStartedAt = startedAt;
    const settled = () => {
      if (lastSeenStartedAt === startedAt) lastSeenStartedAt = 0;
    };
    roomsRpc
      .updateLastSeen({
        roomId: ctx.roomId,
        lat: tick.la,
        lng: tick.ln,
        heading: tick.h ?? null,
        speed: tick.s ?? null,
      })
      .then(
        (res) => {
          // Only back off after a confirmed write — a failed upsert must be
          // retried on the next accepted tick, not blacked out for 60s.
          settled();
          if (res.ok) {
            lastSeenSentAt = Date.now();
            markSent();
          } else if (
            res.error === "not_member" &&
            useMembersStore.getState().members[ctx.userId]?.sharing === false
          ) {
            // The server says the same for paused: still on the trip.
            lastSeenFailedAt = Date.now();
          } else if (res.error === "room_ended" || res.error === "not_member") {
            ctx.onLeaseLost?.();
          } else {
            lastSeenFailedAt = Date.now();
          }
        },
        () => {
          // Transport failure (no signal): retry after a pause, not every tick.
          settled();
          lastSeenFailedAt = Date.now();
        },
      );
  };

  return {
    publish(raw) {
      // role / sharing gate (skipped on a cold background start where the
      // members store is empty — we still want to publish in that case).
      const me = useMembersStore.getState().members[ctx.userId];
      if (me && (me.role !== "traveler" || !me.sharing)) return false;

      const fix = filter(raw);
      if (!fix) return false;
      if (!Number.isFinite(fix.lat) || !Number.isFinite(fix.lng)) return false;
      // Your own path for the trip recap: every accepted fix, throttled or
      // not, but not a stale cached one (the instant first marker).
      if (Date.now() - fix.atMs < TRACK_MAX_FIX_AGE_MS) recordTrackFix(ctx.roomId, fix.lat, fix.lng, fix.atMs);

      const { send, moving } = throttle(fix);
      const own = paint(fix);
      if (!send) {
        if (own.send && !ctx.isBackground()) {
          useMembersStore.getState().applyTick(buildTick(ctx.userId, fix, own.moving, serverNowMs()));
        }
        return false;
      }

      const tick = buildTick(ctx.userId, fix, moving, serverNowMs());

      // The last_seen upsert is a coarse recovery snapshot in BOTH lanes:
      // while broadcasting it backstops late joiners; while the socket is down
      // (typical in background) it's the only lane out. Floor it either way so
      // a reconnect flap can't burst one HTTPS write per tick.
      const now = Date.now();
      const live = isRoomChannelLive();
      const dueForLastSeen =
        now - lastSeenSentAt > (live ? LAST_SEEN_INTERVAL_MS : LAST_SEEN_ALONE_MS) && now - lastSeenFailedAt > LAST_SEEN_RETRY_MS;
      latest = tick;
      if (live) {
        sendLoc(tick);
        markSent();
        if (dueForLastSeen) upsertLastSeen(tick);
      } else if (dueForLastSeen) {
        upsertLastSeen(tick);
      }

      // broadcast.self is off, so paint our own marker locally.
      useMembersStore.getState().applyTick(tick);
      return true;
    },
    resendLatest() {
      if (!latest || !isRoomChannelLive()) return;
      if (serverNowMs() - latest.t > RESEND_MAX_AGE_MS) return;
      sendLoc(latest);
      markSent();
    },
    reset() {
      lastSeenSentAt = 0;
      lastSeenFailedAt = 0;
      lastSeenStartedAt = 0;
      latest = null;
    },
  };
}

// One shared instance per room, reachable from both lanes (incl. headless code).
// The filter/throttle state stays shared, but the lane-specific options are
// refreshed on every call: the foreground watcher usually registers first and
// the headless background task later (or vice versa), and the first-wins
// behavior previously dropped the background throttle multiplier + lease
// teardown. The mutable holder below is read through an indirection so the
// already-created publisher always sees the latest lane options.
let current: {
  publisher: Publisher;
  roomId: string;
  userId: string;
  lane: { isBackground: () => boolean; onLeaseLost?: () => void };
} | null = null;

/**
 * Resolves the shared publisher for a room. `userId` may be passed explicitly
 * (the headless task does this); otherwise it comes from the session store.
 * Returns null when no user identity is available (safe no-op for callers).
 */
export function getPublisher(
  roomId: string,
  opts: { isBackground: () => boolean; userId?: string; onLeaseLost?: () => void },
): Publisher | null {
  const userId = opts.userId ?? useSessionStore.getState().userId;
  if (!userId) return null;
  if (current && current.roomId === roomId && current.userId === userId) {
    // Same room + identity: keep the shared filter/throttle state, adopt the
    // latest lane options (background predicate + lease callback).
    current.lane.isBackground = opts.isBackground;
    if (opts.onLeaseLost) current.lane.onLeaseLost = opts.onLeaseLost;
    return current.publisher;
  }
  const lane: { isBackground: () => boolean; onLeaseLost?: () => void } = {
    isBackground: opts.isBackground,
    onLeaseLost: opts.onLeaseLost,
  };
  current = {
    publisher: createPublisher({
      userId,
      roomId,
      // Indirection: throttle/lease paths created now must observe lane
      // updates from later getPublisher calls for the same room.
      isBackground: () => lane.isBackground(),
      onLeaseLost: () => lane.onLeaseLost?.(),
    }),
    roomId,
    userId,
    lane,
  };
  return current.publisher;
}

export function disposePublisher(): void {
  current = null;
}

// Peers shouldn't wait for the next throttled fix (up to 20 s when standing
// still) to see where we are after a dropout.
setReconnectedHook(() => current?.publisher.resendLatest());
