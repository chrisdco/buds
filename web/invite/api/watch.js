// The web viewer: https://buds-join.vercel.app/watch/CODE
// (docs/next-features.md §3). Someone without the app watches a room live
// in a browser, once the host has turned on "watch in a browser".
//
// This only serves the page shell. The page (watch/app.js) signs in
// anonymously, joins as a viewer and listens on the room's private channel,
// exactly like the app. The Supabase URL and publishable key
// (sb_publishable_…) are public by design (the app ships them too); the key
// comes from the Vercel project's BUDS_SUPABASE_PUBLISHABLE_KEY so it isn't
// kept in the repo.

const SUPABASE_URL = "https://dswnnnzejegixtzlfpwn.supabase.co";
const CODE_RE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/;

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

module.exports = (req, res) => {
  const raw = String((req.query && req.query.code) || "").toUpperCase();
  const code = CODE_RE.test(raw) ? raw : "";
  const config = {
    code,
    supabaseUrl: SUPABASE_URL,
    // The first name it was set up under still works.
    publishableKey: process.env.BUDS_SUPABASE_PUBLISHABLE_KEY || process.env.BUDS_SUPABASE_ANON_KEY || "",
  };
  // JSON inside a <script>: keep "</script>" and friends from breaking out.
  const json = JSON.stringify(config).replace(/</g, "\\u003c");

  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.status(code ? 200 : 404).send(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Watch a trip on Buds</title>
<meta name="robots" content="noindex">
<meta name="theme-color" content="#0B0B0C">
<link rel="icon" href="/favicon.png">
<link rel="stylesheet" href="https://unpkg.com/maplibre-gl@5.6.0/dist/maplibre-gl.css">
<link rel="stylesheet" href="/watch/watch.css">
</head>
<body>
<div id="map" aria-label="Live map"></div>
<section id="panel" aria-live="polite">
  <div class="grip" aria-hidden="true"></div>
  <div id="view"><p class="dim">Loading${code ? ` ${esc(code)}` : ""}…</p></div>
</section>
<script>window.BUDS = ${json};</script>
<script src="https://unpkg.com/maplibre-gl@5.6.0/dist/maplibre-gl.js"></script>
<script type="module" src="/watch/app.js"></script>
</body>
</html>`);
};
