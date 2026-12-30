// The live trip in a browser (docs/web-plan.md):
//   /trip/CODE   join and share your location while the page is open
//   /watch/CODE  only watch, once the host has turned that on
//
// This only serves the page shell. The page (watch/app.js) signs in
// anonymously, joins and uses the room's private channel,
// exactly like the app. The Supabase URL and publishable key
// (sb_publishable_…) are public by design (the app ships them too); the key
// comes from the Vercel project's BUDS_SUPABASE_PUBLISHABLE_KEY so it isn't
// kept in the repo.

const SUPABASE_URL = "https://dswnnnzejegixtzlfpwn.supabase.co";
const CODE_RE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/;

const MARK = require("../lib/mark");
const APK_URL = require("../lib/apk");

module.exports = (req, res) => {
  const raw = String((req.query && req.query.code) || "").toUpperCase();
  const code = CODE_RE.test(raw) ? raw : "";
  const config = {
    code,
    share: Boolean(req.query && req.query.share),
    apkUrl: APK_URL,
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
<title>Live trip on Buds</title>
<meta name="robots" content="noindex">
<meta name="theme-color" content="#FFFFFF">
<link rel="icon" href="/favicon.png">
<link rel="stylesheet" href="https://unpkg.com/maplibre-gl@5.6.0/dist/maplibre-gl.css">
<link rel="stylesheet" href="/watch/watch.css">
</head>
<body>
<div id="map" aria-label="Live map"></div>
<a class="brand" href="/" aria-label="Buds">${MARK}</a>
<section id="panel">
  <div id="view"><p class="dim">Loading…</p></div>
</section>
<p id="say" class="sr" aria-live="polite"></p>
<script>window.BUDS = ${json};</script>
<script src="https://unpkg.com/maplibre-gl@5.6.0/dist/maplibre-gl.js"></script>
<script type="module" src="/watch/app.js"></script>
</body>
</html>`);
};
