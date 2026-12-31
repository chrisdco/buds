import { haversineMeters } from "@/lib/geo";
import { myTravel, profileFor, type RouteProfile } from "@/lib/travel";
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

let running = false;
let selfDeviating = false;
let selfDeviatingRoom: string | null = null;

// What each person's current route was asked for. A road route ends at the
// nearest road, which can be far from the place itself (a fort, a beach), so
// "the destination moved" is judged against this, never the route's last point.
const asked = new Map<string, { from: LatLng; to: LatLng; atMs: number; profile: RouteProfile }>();

interface FetchTask {
  userId: string;
  from: { lat: number; lng: number };
  to: { lat: number; lng: number };
  profile: RouteProfile;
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

    const profile = profileFor(isSelf ? myTravel(snap.room.id) : m.go);
    let needsFetch = false;
    if (!route || route.coords.length < 2) {
      needsFetch = true;
    } else {
      const last = asked.get(m.userId);
      const end = route.coords[route.coords.length - 1];
      const aim = last?.to ?? { lat: end[1], lng: end[0] };
      const destMoved =
        !Number.isFinite(aim.lat) ||
        !Number.isFinite(aim.lng) ||
        haversineMeters(aim.lat, aim.lng, dest.lat, dest.lng) > DEST_MOVED_REFETCH_M;
      const stale = Date.now() - route.fetchedAt > staleMs;

      let deviated = false;
      if (isSelf) {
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

      // Now on foot, or back in the car: other roads, other minutes.
      const switched = (last?.profile ?? "drive") !== profile;
      needsFetch = destMoved || stale || reroute || switched;
    }

    if (needsFetch) {
      tasks.push({
        userId: m.userId,
        from: { lat: m.pos.lat, lng: m.pos.lng },
        to: { lat: dest.lat, lng: dest.lng },
        profile,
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
      const route = await fetchRoute(task.from, task.to, { profile: task.profile });
      asked.set(task.userId, { from: task.from, to: task.to, atMs: Date.now(), profile: task.profile });
      useRouteStore.getState().setRoute(task.userId, route);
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
  useRouteStore.getState().reset();
}
