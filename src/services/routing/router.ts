import type { RouteProfile } from "@/lib/travel";
import { getAppConfig } from "@/lib/appConfig";
import { haversineMeters, round5 } from "@/lib/geo";
import { supabaseConfigured } from "@/lib/supabaseClient";
import { fetchOrsRoute, orsApiKey } from "@/services/routing/ors";
import { fetchOsrmRoute } from "@/services/routing/osrm";
import { fetchProxyRoute } from "@/services/routing/proxy";
import type { LatLng, RouteFetcher } from "@/services/routing/types";
import type { RouteResult } from "@/types/contracts";

const FETCH_TIMEOUT_MS = 8_000;
/**
 * Hedge: if a provider hasn't answered by now, start the next one alongside
 * it and take whichever valid route lands first. Routes usually come back in
 * well under a second; a slow cold start or a stuck provider no longer
 * blocks the whole chain for its full timeout.
 */
export const HEDGE_MS = 2_500;
/** For the straight-line ETA estimate: ~40 km/h by road, ~4.7 km/h on foot. */
const ASSUMED_SPEED_MS: Record<RouteProfile, number> = { drive: 11, walk: 1.3 };
// Identical origin/destination pairs share one fetch: convoy members usually
// route to the same point from ~the same place, and rooms re-resolve on
// every insight tick. 5-decimal rounding (~1m) keeps near-identical requests
// on one key without blurring real moves. Failures cache too (as dashed
// straight lines), capping retry storms at 1/min per O/D while a provider
// is down. Deviation refetches may wait out the TTL — bounded staleness for
// a quieter demo server.
const ROUTE_CACHE_TTL_MS = 60_000;
/** Failures (straight-line estimates) retry sooner: a blip shouldn't stick for a minute. */
const FALLBACK_CACHE_TTL_MS = 15_000;
const routeCache = new Map<string, { route: RouteResult; atMs: number }>();

/** Test seam: the cache is module-global by design (shared across ticks). */
export function clearRouteCache(): void {
  routeCache.clear();
}

function cacheKey(from: LatLng, to: LatLng, profile: RouteProfile): string {
  return `${profile}:${round5(from.lat)},${round5(from.lng)}>${round5(to.lat)},${round5(to.lng)}`;
}

export function straightLineRoute(from: LatLng, to: LatLng, profile: RouteProfile = "drive"): RouteResult {
  const distanceM = haversineMeters(from.lat, from.lng, to.lat, to.lng);
  return {
    coords: [
      [from.lng, from.lat],
      [to.lng, to.lat],
    ],
    distanceM,
    durationS: distanceM / ASSUMED_SPEED_MS[profile],
    source: "straightline",
    fetchedAt: Date.now(),
  };
}

type Attempt = { fetcher: RouteFetcher; source: "ors" | "osrm" };
type Routed = Omit<RouteResult, "fetchedAt">;

/**
 * Run the chain hedged: provider i starts when i-1 fails or has been quiet
 * for HEDGE_MS. First valid answer wins and aborts the rest; null when all
 * fail. Each provider still has its own FETCH_TIMEOUT_MS.
 */
function raceChain(chain: Attempt[], from: LatLng, to: LatLng, profile: RouteProfile): Promise<Routed | null> {
  return new Promise((resolve) => {
    const controllers: AbortController[] = [];
    const timers: ReturnType<typeof setTimeout>[] = [];
    let started = 0;
    let failed = 0;
    let done = false;
    const finish = (r: Routed | null) => {
      if (done) return;
      done = true;
      timers.forEach(clearTimeout);
      controllers.forEach((c) => c.abort());
      resolve(r);
    };
    const startNext = () => {
      if (done || started >= chain.length) return;
      const { fetcher, source } = chain[started++];
      const controller = new AbortController();
      controllers.push(controller);
      timers.push(setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS));
      const hedge = setTimeout(startNext, HEDGE_MS);
      timers.push(hedge);
      fetcher(from, to, controller.signal, profile)
        .then((result) => {
          if (!isValidRoutePayload(result)) throw new Error("invalid route payload");
          finish({ ...result, source });
        })
        .catch(() => {
          clearTimeout(hedge);
          failed++;
          if (failed >= chain.length) finish(null);
          else if (failed >= started) startNext();
        });
    };
    startNext();
  });
}

/**
 * The routing chain: our `route` proxy (unless switched off in app_config)
 * -> ORS (if a key is configured) -> OSRM demo -> straight-line estimate,
 * hedged (see HEDGE_MS) rather than strictly one after another. Never
 * rejects — the worst case is a dashed straight line labeled as an estimate.
 */
export async function fetchRoute(
  from: LatLng,
  to: LatLng,
  deps: {
    ors?: RouteFetcher;
    osrm?: RouteFetcher;
    proxy?: RouteFetcher;
    hasOrsKey?: boolean;
    useProxy?: boolean;
    profile?: RouteProfile;
  } = {},
): Promise<RouteResult> {
  const profile = deps.profile ?? "drive";
  const key = cacheKey(from, to, profile);
  const hit = routeCache.get(key);
  const ttl = hit?.route.source === "straightline" ? FALLBACK_CACHE_TTL_MS : ROUTE_CACHE_TTL_MS;
  if (hit && Date.now() - hit.atMs < ttl) {
    return { ...hit.route, fetchedAt: Date.now() };
  }

  const hasKey = deps.hasOrsKey ?? orsApiKey() != null;
  const useProxy = deps.useProxy ?? (supabaseConfigured && getAppConfig().routing.proxy);
  const chain: Attempt[] = [];
  // The proxy's answer comes from ORS or OSRM server-side; it is labelled
  // "osrm" here only for the dashed/solid distinction, which is all
  // `source` drives.
  if (useProxy) chain.push({ fetcher: deps.proxy ?? fetchProxyRoute, source: "osrm" });
  if (hasKey) chain.push({ fetcher: deps.ors ?? fetchOrsRoute, source: "ors" });
  chain.push({ fetcher: deps.osrm ?? fetchOsrmRoute, source: "osrm" });

  const won = await raceChain(chain, from, to, profile);
  if (won) {
    const routed = { ...won, fetchedAt: Date.now() };
    routeCache.set(key, { route: routed, atMs: Date.now() });
    return routed;
  }
  const fallback = straightLineRoute(from, to, profile);
  routeCache.set(key, { route: fallback, atMs: Date.now() });
  return fallback;
}

/** Guards the turf/ETA pipeline against malformed provider payloads. */
function isValidRoutePayload(
  result: Omit<RouteResult, "source" | "fetchedAt">,
): boolean {
  if (!result || !Array.isArray(result.coords) || result.coords.length < 2) {
    return false;
  }
  if (!Number.isFinite(result.distanceM) || !Number.isFinite(result.durationS)) {
    return false;
  }
  return result.coords.every(
    (c) =>
      Array.isArray(c) &&
      c.length >= 2 &&
      Number.isFinite(c[0]) &&
      Number.isFinite(c[1]),
  );
}
