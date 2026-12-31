import { haversineMeters } from "@/lib/geo";
import { serverNowMs } from "@/lib/time";
import type { ClientSnapshot, ModeStrategy } from "@/modes/types";
import type { LatLng } from "@/services/routing/types";
import { routeTargetFor } from "@/modes/stop";
import { travelers } from "@/modes/shared";
import { DEVIATION_THRESHOLD_M, distanceFromRouteM } from "@/services/routing/deviation";
import { fetchRoute } from "@/services/routing/router";
import { sendEvt } from "@/services/realtime/roomChannel";
import { useRouteStore } from "@/stores/routeStore";

// Route refetch policy (plan §M2): deviation or staleness, with quota care —
// my own route refreshes fastest (drives my ETA + deviation detection),
// peers' routes slower (display only), leader-chase routes in between
// (the target moves). Peers refresh by how strongly the viewer draws them
// (docs/route-view.md 9.2): primary/secondary every 5 min, context and
// hidden every 10 (hidden still needs a fresh-ish ETA for the lenses'
// ordering until the matrix API lands). Fetches run sequentially with a
// gap so the OSRM demo server's ~1 req/s courtesy limit is respected even
// with 9 peers.
const SELF_STALE_MS = 120_000;
const OTHERS_STALE_MS = 300_000;
const BACKGROUND_STALE_MS = 600_000;
const LEADER_TARGET_STALE_MS = 60_000;
const DEST_MOVED_REFETCH_M = 50;
// Off their route: ask again only after a pause and some real movement.
// Someone standing far from any road is "off route" for good.
const REROUTE_GAP_MS = 10_000;
const REROUTE_MOVED_M = 30;
// >1000ms keeps us under the OSRM demo ~1 req/s courtesy limit (plus jitter
// from fetch latency itself); the old 400ms could burst at 2.5 req/s on join.
const FETCH_GAP_MS = 1_100;
// Every provider failed: ask again after 30 s. For others, then after 60 s and
// every 2 min; my own route is the one I'm looking at, so it stays at 30.
const FAILED_HOLD_MS = 30_000;
const FAILED_HOLD_MAX_MS = 120_000;

let running = false;
let selfDeviating = false;
let selfDeviatingRoom: string | null = null;

// What each person's current route was asked for. A road route ends at the
// nearest road, which can be far from the place itself (a fort, a beach), so
// "the destination moved" is judged against this, never the route's last point.
// With a leader as the target, whose position it was: a moving target is paced
// by time, and only a different leader counts as a new place.
interface Asked {
  from: LatLng;
  to: LatLng;
  leaderId: string | null;
  atMs: number;
}
const asked = new Map<string, Asked>();
/** Lookups that only got a straight-line estimate, until one works again. */
const failed = new Map<string, Asked & { count: number }>();

const apartM = (a: LatLng, b: LatLng) => haversineMeters(a.lat, a.lng, b.lat, b.lng);

function sameTarget(a: Asked, to: LatLng, leaderId: string | null): boolean {
  return leaderId != null || a.leaderId != null
    ? a.leaderId === leaderId
    : apartM(a.to, to) <= DEST_MOVED_REFETCH_M;
}

interface FetchTask {
  userId: string;
  from: { lat: number; lng: number };
  to: { lat: number; lng: number };
  leaderId: string | null;
}

function collectTasks(
  snap: ClientSnapshot,
  strategy: ModeStrategy,
  myUserId: string | null,
): FetchTask[] {
  const tasks: FetchTask[] = [];
  const store = useRouteStore.getState();

  // The once-per-episode deviation latch is per-room: a room switch without a
  // full unmount must not suppress the first deviation in the new room.
  if (selfDeviatingRoom !== snap.room.id) {
    selfDeviatingRoom = snap.room.id;
    selfDeviating = false;
  }

  for (const m of travelers(snap)) {
    if (!m.pos) continue;

    // A regroup stop, while set, comes before the destination.
    const dest = routeTargetFor(strategy, snap, m.userId);
    if (!dest || m.arrivedAt != null) {
      store.clearRoute(m.userId);
      continue;
    }

    const isSelf = m.userId === myUserId;
    const route = snap.routes[m.userId];
    const tier = store.tiers[m.userId];
    const staleMs =
      dest.kind === "leader"
        ? LEADER_TARGET_STALE_MS
        : isSelf
          ? SELF_STALE_MS
          : tier === "context" || tier === "hidden"
            ? BACKGROUND_STALE_MS
            : OTHERS_STALE_MS;

    const leaderId = dest.kind === "leader" ? snap.room.leader_id : null;
    const miss = failed.get(m.userId);
    const holdMs = isSelf
      ? FAILED_HOLD_MS
      : Math.min(staleMs, FAILED_HOLD_MAX_MS, FAILED_HOLD_MS * 2 ** ((miss?.count ?? 1) - 1));
    const held = miss != null && sameTarget(miss, dest, leaderId) && Date.now() - miss.atMs < holdMs;

    let needsFetch = false;
    if (!route || route.coords.length < 2) {
      needsFetch = true;
    } else {
      const last = asked.get(m.userId);
      const end = route.coords[route.coords.length - 1];
      const aim = last?.to ?? { lat: end[1], lng: end[0] };
      const destMoved = last
        ? !sameTarget(last, dest, leaderId)
        : !Number.isFinite(aim.lat) || !Number.isFinite(aim.lng) || apartM(aim, dest) > DEST_MOVED_REFETCH_M;
      const estimate = route.source === "straightline";
      // Same two ends, same road: only movement makes an old route stale.
      const moved =
        !last || apartM(last.from, m.pos) > DEST_MOVED_REFETCH_M || apartM(last.to, dest) > DEST_MOVED_REFETCH_M;
      const stale = (estimate && miss != null) || (Date.now() - route.fetchedAt > staleMs && (moved || estimate));

      let deviated = false;
      // An estimate isn't a road to leave, and a follower's route ends where
      // the leader was a minute ago: the separation alert covers those.
      if (isSelf && !estimate && dest.kind !== "leader") {
        const offM = distanceFromRouteM(route, m.pos.lat, m.pos.lng);
        deviated = offM > DEVIATION_THRESHOLD_M;
        // Self-reported deviation event, once per episode (plan §6).
        if (deviated && !selfDeviating) {
          selfDeviating = true;
          sendEvt({ k: "deviated", u: m.userId, t: serverNowMs(), offM: Math.round(offM) });
        } else if (!deviated && selfDeviating && offM < DEVIATION_THRESHOLD_M / 2) {
          selfDeviating = false;
        }
      }

      const reroute =
        deviated &&
        (!last ||
          (Date.now() - last.atMs > REROUTE_GAP_MS &&
            haversineMeters(last.from.lat, last.from.lng, m.pos.lat, m.pos.lng) > REROUTE_MOVED_M));

      needsFetch = destMoved || stale || reroute;
    }

    // Held only here: leaving my route is noticed either way.
    if (needsFetch && !held) {
      tasks.push({
        userId: m.userId,
        from: { lat: m.pos.lat, lng: m.pos.lng },
        to: { lat: dest.lat, lng: dest.lng },
        leaderId,
      });
    }
  }

  // My route first — it drives my ETA and deviation detection.
  return tasks.sort((a, b) =>
    a.userId === myUserId ? -1 : b.userId === myUserId ? 1 : 0,
  );
}

/**
 * Reconcile cached routes with the current snapshot. Cheap when nothing is
 * stale; safe to call on every insight tick. Concurrent calls coalesce.
 */
export async function ensureRoutes(
  snap: ClientSnapshot,
  strategy: ModeStrategy,
  myUserId: string | null,
): Promise<void> {
  if (running) return;
  running = true;
  try {
    const tasks = collectTasks(snap, strategy, myUserId);
    for (let i = 0; i < tasks.length; i++) {
      const task = tasks[i];
      const route = await fetchRoute(task.from, task.to);
      const ask: Asked = { from: task.from, to: task.to, leaderId: task.leaderId, atMs: Date.now() };
      const store = useRouteStore.getState();
      let keep = false;
      if (route.source === "straightline") {
        const miss = failed.get(task.userId);
        const again = miss && sameTarget(miss, task.to, task.leaderId);
        failed.set(task.userId, { ...ask, count: again ? miss.count + 1 : 1 });
        // A road route to the same place beats a line across country.
        const last = asked.get(task.userId);
        const shown = store.routes[task.userId];
        keep = shown != null && shown.source !== "straightline" && last != null && sameTarget(last, task.to, task.leaderId);
      } else {
        failed.delete(task.userId);
      }
      if (!keep) {
        asked.set(task.userId, ask);
        store.setRoute(task.userId, route);
      }
      // Pace all but the trailing fetch; don't hold `running` an extra gap
      // after the last task.
      if (i < tasks.length - 1) {
        await new Promise((resolve) => setTimeout(resolve, FETCH_GAP_MS));
      }
    }
  } finally {
    running = false;
  }
}

export function resetRouteManager(): void {
  selfDeviating = false;
  selfDeviatingRoom = null;
  asked.clear();
  failed.clear();
  useRouteStore.getState().reset();
}
