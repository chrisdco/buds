// Sends one queued push (migration 0022).
//
// POST { id } -> 200 { ok: true, sent } | 404 (no such push: used or made up)
//
// Public (verify_jwt off): the database calls it. The id is the access: a
// random uuid, written by a trigger and deleted here, so it works once.
// The caller chooses nothing about who gets what.

import { createClient } from "jsr:@supabase/supabase-js@2";

const EXPO_PUSH = "https://exp.host/--/api/v2/push/send";
const UUID_RE = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

const admin = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false } },
);

interface Queued {
  kind: "invite" | "sos";
  tag: string;
  title: string;
  body: string;
  code?: string;
  room?: string;
}
interface Ticket {
  status: "ok" | "error";
  details?: { error?: string };
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

async function send(messages: unknown[]): Promise<Ticket[]> {
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, 1000 * 3 ** (attempt - 1)));
    try {
      const res = await fetch(EXPO_PUSH, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(messages),
        signal: AbortSignal.timeout(10_000),
      });
      if (res.status === 429 || res.status >= 500) continue;
      const out = await res.json();
      if (out.errors) console.error("push rejected", JSON.stringify(out.errors).slice(0, 500));
      return out.data ?? [];
    } catch (e) {
      console.error("push attempt failed", String(e));
    }
  }
  return [];
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json(405, { ok: false });
  const { id } = await req.json().catch(() => ({ id: null }));
  if (typeof id !== "string" || !UUID_RE.test(id)) return json(400, { ok: false });

  // Deleting is claiming: a second call with the same id finds nothing.
  const { data: row } = await admin.from("push_outbox").delete().eq("id", id).select("to_ids, message").maybeSingle();
  if (!row) return json(404, { ok: false });

  const { data: phones } = await admin.from("push_tokens").select("token").in("user_id", row.to_ids);
  const tokens = (phones ?? []).map((p) => p.token as string).slice(0, 100);
  if (tokens.length === 0) return json(200, { ok: true, sent: 0 });

  const m = row.message as Queued;
  const sos = m.kind === "sos";
  const tickets = await send(
    tokens.map((to) => ({
      to,
      title: m.title,
      body: m.body,
      tag: m.tag,
      channelId: sos ? "buds-sos" : "buds-invites",
      priority: "high",
      sound: "default",
      // An SOS from an hour ago is history; an invite is good for the evening.
      ttl: sos ? 30 * 60 : 6 * 60 * 60,
      data: sos ? { kind: "sos", room: m.room } : { kind: "invite", code: m.code },
    })),
  );

  // Uninstalled, or notifications revoked: forget that phone.
  const gone = tokens.filter((_, i) => tickets[i]?.details?.error === "DeviceNotRegistered");
  if (gone.length) await admin.from("push_tokens").delete().in("token", gone);
  const failed = tickets.filter((t) => t.status === "error" && t.details?.error !== "DeviceNotRegistered");
  if (failed.length) console.error("push errors", JSON.stringify(failed).slice(0, 500));

  return json(200, { ok: true, sent: tickets.filter((t) => t.status === "ok").length });
});
