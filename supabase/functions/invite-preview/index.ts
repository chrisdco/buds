// Invite preview for the web invite page (web/invite, docs/product-plan.md).
//
// GET ?code=ABC234 -> 200 { ok: true, room: { name, mode, host, dest, buds, endsAt, webView, webJoin } }
//                  -> 200 { ok: false, error: "not_found" }  (no active room with that code)
//                  -> 400 { ok: false, error: "bad_code" }
//
// Public (deployed with verify_jwt off): the invite page has no session and
// must not carry a key. The room code is the access, as it is for joining,
// and this returns less than joining shows: no positions, no member names
// beyond the host's first name, no ids.

import { createClient } from "jsr:@supabase/supabase-js@2";

// Same alphabet as generate_room_code() in 0002_rpcs.sql.
const CODE_RE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/;

const admin = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false } },
);

// Crude per-instance limit: enough to make guessing codes slow.
const hits = new Map<string, { n: number; resetAt: number }>();
function rateLimited(key: string): boolean {
  const now = Date.now();
  const h = hits.get(key);
  if (!h || h.resetAt < now) {
    hits.set(key, { n: 1, resetAt: now + 60_000 });
    if (hits.size > 5_000) hits.clear();
    return false;
  }
  h.n += 1;
  return h.n > 30;
}

const json = (status: number, body: unknown, cacheS = 0) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": cacheS ? `public, max-age=${cacheS}` : "no-store",
    },
  });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, {
      headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET" },
    });
  }
  if (req.method !== "GET") return json(405, { ok: false, error: "GET only" });

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (rateLimited(ip)) return json(429, { ok: false, error: "rate_limited" });

  const code = (new URL(req.url).searchParams.get("code") ?? "").toUpperCase();
  if (!CODE_RE.test(code)) return json(400, { ok: false, error: "bad_code" });

  const { data: room } = await admin
    .from("rooms")
    .select("id, name, mode, host_id, leader_id, expires_at, settings")
    .eq("code", code)
    .eq("status", "active")
    .maybeSingle();
  if (!room || (room.expires_at && new Date(room.expires_at).getTime() < Date.now())) {
    return json(200, { ok: false, error: "not_found" }, 30);
  }

  const [{ data: members }, { data: dests }] = await Promise.all([
    admin
      .from("room_members")
      .select("id, user_id, display_name")
      .eq("room_id", room.id)
      .is("left_at", null)
      .eq("kicked", false)
      // Browser viewers watch; they aren't buds on the trip.
      .neq("role", "viewer"),
    admin.from("destinations").select("member_id, label").eq("room_id", room.id),
  ]);
  const list = members ?? [];
  const host = list.find((m) => m.user_id === room.host_id);
  const leader = list.find((m) => m.user_id === room.leader_id);
  const roomDest = (dests ?? []).find((d) => d.member_id == null);
  const leaderDest = leader ? (dests ?? []).find((d) => d.member_id === leader.id) : undefined;

  return json(
    200,
    {
      ok: true,
      room: {
        name: room.name,
        mode: room.mode,
        host: host?.display_name.split(/\s+/)[0] ?? null,
        dest: roomDest?.label ?? (room.mode === "leader" ? leaderDest?.label : null) ?? null,
        buds: list.length,
        endsAt: room.expires_at,
        // The host lets people watch in a browser (/watch/CODE).
        webView: (room.settings as { web_view?: boolean } | null)?.web_view === true,
        // Friends can join and share from a browser (/trip/CODE).
        webJoin: (room.settings as { web_join?: boolean } | null)?.web_join === true,
      },
    },
    30,
  );
});
