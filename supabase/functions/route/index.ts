// Routing proxy (docs/route-view.md, phase 0).
//
// POST { from: {lat,lng}, to: {lat,lng}, profile?: "drive"|"walk"|"cycle" }
// -> 200 { coords: [lng,lat][], distanceM, durationS, provider, steps? }
// -> 4xx/5xx { error }   (the app then falls back to its direct chain)
//
// Why a proxy: provider keys stay server-side, one shared cache serves
// every user (convoys ask for nearly identical routes), per-user rate
// limiting protects the free tiers, and the provider can change here
// without an app release.
//
// Providers, in order: ORS (if the ORS_API_KEY secret is set) -> OSRM
// (OSRM_URL_DRIVE / _WALK / _CYCLE secrets, else the public demo for
// driving and FOSSGIS for walk and cycle). Hedged: OSRM starts alongside
// a slow ORS after HEDGE_MS, and the first valid route wins.

import { createClient } from "jsr:@supabase/supabase-js@2";

type Profile = "drive" | "walk" | "cycle";
interface LatLng {
  lat: number;
  lng: number;
}
interface Step {
  type: string;
  modifier?: string;
  name: string;
  location: [number, number];
}
interface Route {
  coords: [number, number][];
  distanceM: number;
  durationS: number;
  provider: "ors" | "osrm";
  /** Maneuvers for in-app navigation, OSRM vocabulary. */
  steps?: Step[];
}

// ORS instruction types -> OSRM type/modifier.
const ORS_STEP: Record<number, [string, string?]> = {
  0: ["turn", "left"],
  1: ["turn", "right"],
  2: ["turn", "sharp left"],
  3: ["turn", "sharp right"],
  4: ["turn", "slight left"],
  5: ["turn", "slight right"],
  6: ["continue", "straight"],
  7: ["roundabout"],
  8: ["exit roundabout"],
  9: ["turn", "uturn"],
  10: ["arrive"],
  11: ["depart"],
  12: ["fork", "slight left"],
  13: ["fork", "slight right"],
};

const CACHE_TTL_S = 10 * 60;
const PROVIDER_TIMEOUT_MS = 6_000;
// Start the next provider if the current one is quiet this long; first
// valid route wins. Keeps a slow ORS from holding every request hostage.
const HEDGE_MS = 1_500;
// Best-effort per-user limit, per function instance. Enough to stop a
// runaway client loop; a shared limit would need a table and isn't worth
// the latency yet.
const RATE_PER_MIN = 40;
// ~5 m: OSRM/ORS geometries carry far more points than a phone map needs.
const SIMPLIFY_TOLERANCE_DEG = 0.00005;

const ORS_PROFILE: Record<Profile, string> = {
  drive: "driving-car",
  walk: "foot-walking",
  cycle: "cycling-regular",
};
const OSRM_DEFAULT: Record<Profile, string> = {
  drive: "https://router.project-osrm.org/route/v1/driving",
  walk: "https://routing.openstreetmap.de/routed-foot/route/v1/foot",
  cycle: "https://routing.openstreetmap.de/routed-bike/route/v1/bike",
};

const admin = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false } },
);

const hits = new Map<string, number[]>();

function rateLimited(userId: string): boolean {
  const now = Date.now();
  const recent = (hits.get(userId) ?? []).filter((t) => now - t < 60_000);
  recent.push(now);
  hits.set(userId, recent);
  if (hits.size > 5_000) hits.clear(); // bound memory on a long-lived instance
  return recent.length > RATE_PER_MIN;
}

function isLatLng(v: unknown): v is LatLng {
  const p = v as LatLng;
  return (
    !!p &&
    Number.isFinite(p.lat) &&
    Number.isFinite(p.lng) &&
    Math.abs(p.lat) <= 90 &&
    Math.abs(p.lng) <= 180
  );
}

const r5 = (n: number) => n.toFixed(5);
// v2: entries carry steps.
const cacheKey = (p: Profile, a: LatLng, b: LatLng) =>
  `v2:${p}:${r5(a.lat)},${r5(a.lng)}>${r5(b.lat)},${r5(b.lng)}`;

/** Douglas-Peucker on lng/lat degrees (fine at route scale). */
function simplify(points: [number, number][], tol: number): [number, number][] {
  if (points.length < 3) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop()!;
    const [ax, ay] = points[s];
    const [bx, by] = points[e];
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    let maxD = 0;
    let idx = -1;
    for (let i = s + 1; i < e; i++) {
      const [px, py] = points[i];
      let t = len2 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
      t = Math.max(0, Math.min(1, t));
      const ex = ax + t * dx - px;
      const ey = ay + t * dy - py;
      const d = ex * ex + ey * ey;
      if (d > maxD) {
        maxD = d;
        idx = i;
      }
    }
    if (idx !== -1 && maxD > tol * tol) {
      keep[idx] = 1;
      stack.push([s, idx], [idx, e]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

/** Providers in order, each started on the previous one's failure or after HEDGE_MS. */
function hedged(chain: (() => Promise<Route>)[]): Promise<Route | null> {
  return new Promise((resolve) => {
    let started = 0;
    let failed = 0;
    let done = false;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const finish = (r: Route | null) => {
      if (done) return;
      done = true;
      timers.forEach(clearTimeout);
      resolve(r);
    };
    const startNext = () => {
      if (done || started >= chain.length) return;
      const attempt = chain[started++];
      const hedge = setTimeout(startNext, HEDGE_MS);
      timers.push(hedge);
      attempt()
        .then((r) => {
          if (!valid(r)) throw new Error("invalid");
          finish(r);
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

async function withTimeout<T>(run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), PROVIDER_TIMEOUT_MS);
  try {
    return await run(ctrl.signal);
  } finally {
    clearTimeout(timer);
  }
}

async function viaOrs(p: Profile, a: LatLng, b: LatLng, key: string): Promise<Route> {
  return withTimeout(async (signal) => {
    const res = await fetch(
      `https://api.openrouteservice.org/v2/directions/${ORS_PROFILE[p]}/geojson`,
      {
        method: "POST",
        signal,
        headers: { Authorization: key, "Content-Type": "application/json" },
        body: JSON.stringify({ coordinates: [[a.lng, a.lat], [b.lng, b.lat]] }),
      },
    );
    if (!res.ok) throw new Error(`ORS ${res.status}`);
    const json = await res.json();
    const f = json?.features?.[0];
    if (!f) throw new Error("ORS no route");
    const coords: [number, number][] = f.geometry.coordinates;
    const steps: Step[] = [];
    for (const seg of f.properties?.segments ?? []) {
      for (const st of seg?.steps ?? []) {
        const kind = ORS_STEP[st?.type as number];
        const loc = coords[st?.way_points?.[0]];
        if (!kind || !loc) continue;
        steps.push({ type: kind[0], modifier: kind[1], name: st.name === "-" ? "" : (st.name ?? ""), location: loc });
      }
    }
    return {
      coords,
      distanceM: f.properties.summary.distance,
      durationS: f.properties.summary.duration,
      provider: "ors",
      steps: steps.length ? steps : undefined,
    };
  });
}

async function viaOsrm(p: Profile, a: LatLng, b: LatLng): Promise<Route> {
  const custom = Deno.env.get(`OSRM_URL_${p.toUpperCase()}`)?.replace(/\/+$/, "");
  const base = custom || OSRM_DEFAULT[p];
  return withTimeout(async (signal) => {
    const res = await fetch(
      `${base}/${a.lng},${a.lat};${b.lng},${b.lat}?overview=full&geometries=geojson&steps=true`,
      { signal, headers: { "User-Agent": "buds-routing-proxy" } },
    );
    if (!res.ok) throw new Error(`OSRM ${res.status}`);
    const json = await res.json();
    const r = json?.routes?.[0];
    if (json?.code !== "Ok" || !r) throw new Error(`OSRM ${json?.code ?? "no route"}`);
    const steps: Step[] = [];
    for (const leg of r.legs ?? []) {
      for (const st of leg?.steps ?? []) {
        const m = st?.maneuver;
        if (!m?.type || !Array.isArray(m.location)) continue;
        steps.push({ type: m.type, modifier: m.modifier, name: st.name ?? "", location: m.location });
      }
    }
    return {
      coords: r.geometry.coordinates,
      distanceM: r.distance,
      durationS: r.duration,
      provider: "osrm",
      steps: steps.length ? steps : undefined,
    };
  });
}

function valid(r: Route): boolean {
  return (
    Array.isArray(r.coords) &&
    r.coords.length >= 2 &&
    Number.isFinite(r.distanceM) &&
    Number.isFinite(r.durationS) &&
    r.coords.every((c) => Number.isFinite(c?.[0]) && Number.isFinite(c?.[1]))
  );
}

// The live page in a browser (web/invite/watch) calls this too. Any origin is
// fine: every call needs a signed-in user's token.
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...CORS },
  });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json(405, { error: "POST only" });

  // verify_jwt (on by default) already rejected missing/invalid tokens;
  // decode the subject only for rate limiting.
  const token = req.headers.get("Authorization")?.replace(/^Bearer /, "") ?? "";
  let userId = "anon";
  try {
    userId = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).sub ?? "anon";
  } catch {
    // keep "anon"
  }
  if (rateLimited(userId)) return json(429, { error: "rate limited" });

  let body: { from?: unknown; to?: unknown; profile?: unknown };
  try {
    body = await req.json();
  } catch {
    return json(400, { error: "invalid JSON" });
  }
  const { from, to } = body;
  const profile: Profile =
    body.profile === "walk" || body.profile === "cycle" ? body.profile : "drive";
  if (!isLatLng(from) || !isLatLng(to)) return json(400, { error: "from/to must be {lat,lng}" });

  const key = cacheKey(profile, from, to);
  const { data: cached } = await admin
    .from("route_cache")
    .select("route")
    .eq("key", key)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  if (cached?.route) return json(200, { ...cached.route, cached: true });

  const orsKey = Deno.env.get("ORS_API_KEY");
  const chain: (() => Promise<Route>)[] = [];
  if (orsKey) chain.push(() => viaOrs(profile, from, to, orsKey));
  chain.push(() => viaOsrm(profile, from, to));

  const route = await hedged(chain);
  if (route) {
    route.coords = simplify(route.coords, SIMPLIFY_TOLERANCE_DEG);
    const expires = new Date(Date.now() + CACHE_TTL_S * 1000).toISOString();
    // Fire-and-forget: a cache write failure must not fail the request.
    // waitUntil keeps the instance alive until the write lands.
    const write = admin
      .from("route_cache")
      .upsert({ key, route, expires_at: expires })
      .then(() => {
        if (Math.random() < 0.02) {
          return admin.from("route_cache").delete().lt("expires_at", new Date().toISOString());
        }
      });
    (globalThis as { EdgeRuntime?: { waitUntil(p: Promise<unknown>): void } }).EdgeRuntime?.waitUntil(
      Promise.resolve(write),
    );
    return json(200, route);
  }
  return json(502, { error: "all providers failed" });
});
