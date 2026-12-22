// Deletes the files of trip photos that are gone (migration 0023).
//
// POST -> 200 { ok: true, deleted }
//
// Public (verify_jwt off): the database calls it when a photo goes, and once
// an hour. It takes no input and only empties a list the database wrote, so
// a stranger calling it does nothing but the work that was due anyway.

import { createClient } from "jsr:@supabase/supabase-js@2";

const admin = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false } },
);

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return json(405, { ok: false });
  let deleted = 0;
  let done: string[] = [];
  // Whatever is left after this waits for the next hour.
  for (let round = 0; round < 10; round++) {
    const { data, error } = await admin.rpc("take_photo_trash", { p_done: done });
    if (error) {
      console.error("trash list failed", error.message);
      return json(500, { ok: false });
    }
    const paths = (data ?? []) as string[];
    if (paths.length === 0) return json(200, { ok: true, deleted });
    const { error: failed } = await admin.storage.from("trip-photos").remove(paths);
    if (failed) {
      // Still on the list, so the next run tries again.
      console.error("delete failed", failed.message);
      return json(502, { ok: false, deleted });
    }
    // Also counts files that were never uploaded: nothing to delete is done.
    done = paths;
    deleted += paths.length;
  }
  await admin.rpc("take_photo_trash", { p_done: done });
  return json(200, { ok: true, deleted });
});
