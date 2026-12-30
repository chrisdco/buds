// The page an invite link opens: https://buds-join.vercel.app/join/CODE.
//
// Server-rendered so WhatsApp's link preview (Open Graph) names the trip.
// Room details come from the public invite-preview edge function, which
// returns only the room name, mode, destination label, host's first name
// and head count. No keys live here.
//
// With Buds installed, "Open in Buds" hands the link to the app (an Android
// intent; App Links will open the app directly once a build declares them).
// Without it, "Get Buds" goes to the newest preview APK.

const PREVIEW_URL = "https://dswnnnzejegixtzlfpwn.supabase.co/functions/v1/invite-preview";
const APK_URL = require("../lib/apk");
const PACKAGE = "com.buds.app";
const CODE_RE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/;

const MODE_LINE = {
  converge: "Meet up",
  leader: "Convoy",
  formation: "Stay together",
  multitrack: "Own way",
  solo: "Share live",
};

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

async function fetchPreview(code) {
  try {
    const r = await fetch(`${PREVIEW_URL}?code=${code}`, { signal: AbortSignal.timeout(2500) });
    const body = await r.json();
    return body && body.ok ? body.room : null;
  } catch {
    return null;
  }
}

function headline(room) {
  const who = room.host || "A bud";
  if (room.mode === "solo") return `${who} is sharing their location`;
  if (room.dest) return room.mode === "leader" ? `${who} is leading a convoy to ${room.dest}` : `${who} is heading to ${room.dest}`;
  return `${who} invited you to “${room.name}”`;
}

function page({ code, room, origin }) {
  const title = room ? headline(room) : code ? "Join a trip on Buds" : "Buds";
  const sub = room
    ? `${MODE_LINE[room.mode] || "Trip"} · ${room.buds} ${room.buds === 1 ? "bud" : "buds"} in the room`
    : code
      ? "This invite has ended or the code is wrong. Ask for a new link."
      : "See your group on one map until everyone arrives.";
  const appLink = code
    ? `intent://join/${code}#Intent;scheme=buds;package=${PACKAGE};S.browser_fallback_url=${encodeURIComponent(APK_URL)};end`
    : null;
  const url = code ? `${origin}/join/${code}` : origin;
  const desc = room ? `${sub}. Open the link to join on Buds.` : sub;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Buds">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(url)}">
<meta property="og:image" content="${esc(origin)}/icon.png">
<meta name="twitter:card" content="summary">
<meta name="robots" content="noindex">
<link rel="icon" href="/favicon.png">
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body { margin: 0; min-height: 100vh; background: #0B0B0C; color: #fff;
    font: 16px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
    display: flex; align-items: center; justify-content: center; padding: 24px; }
  main { width: 100%; max-width: 380px; }
  .logo { width: 56px; height: 56px; border-radius: 14px; display: block; margin-bottom: 28px; }
  h1 { font-size: 26px; line-height: 1.2; margin: 0 0 8px; font-weight: 700; letter-spacing: -0.01em; }
  .sub { color: #A8A8A8; margin: 0 0 28px; }
  .room { background: #18181A; border-radius: 16px; padding: 16px 18px; margin-bottom: 28px; }
  .room .k { color: #A8A8A8; font-size: 13px; }
  .room .code { font-size: 28px; font-weight: 800; letter-spacing: 8px; font-variant-numeric: tabular-nums; }
  a.btn { display: block; text-align: center; text-decoration: none; border-radius: 999px;
    padding: 15px 20px; font-weight: 600; margin-bottom: 12px; }
  .primary { background: #fff; color: #0B0B0C; }
  .ghost { color: #fff; border: 1px solid #2C2C2F; }
  .note { color: #A8A8A8; font-size: 13px; margin-top: 18px; }
  /* Buds is an Android app: elsewhere its buttons lead nowhere. */
  .other { display: none; }
  .not-android .android { display: none; }
  .not-android .other { display: block; }
</style>
<script>
  // In the page, not on the server: the page is cached for everyone.
  if (!/Android/i.test(navigator.userAgent)) document.documentElement.classList.add("not-android");
</script>
</head>
<body>
<main>
  <img class="logo" src="/icon.png" alt="Buds">
  <h1>${esc(title)}</h1>
  <p class="sub">${esc(sub)}</p>
  ${
    code && room
      ? `<div class="room"><div class="k">Room code</div><div class="code">${esc(code)}</div></div>
  <div class="android">
    <a class="btn primary" href="${esc(appLink)}">Open in Buds</a>
    <a class="btn ghost" href="${esc(APK_URL)}">Get Buds for Android</a>
    ${room.webView ? `<a class="btn ghost" href="/watch/${esc(code)}">Watch in browser</a>` : ""}
    <p class="note">New to Buds? Install it, then tap this link again, or enter the code in Join.</p>
  </div>
  <div class="other">
    ${
      room.webView
        ? `<a class="btn primary" href="/watch/${esc(code)}">Watch in browser</a>
    <p class="note">See everyone live on the map, nothing to install. To share your own location, open this link on an Android phone.</p>`
        : `<p class="note">Buds is only on Android for now. Ask ${esc(room.host || "the host")} to tap “Let people without Buds watch in a browser” on the trip’s invite screen, then open this link again.</p>`
    }
  </div>`
      : `<div class="android"><a class="btn primary" href="${esc(APK_URL)}">Get Buds for Android</a></div>`
  }
</main>
</body>
</html>`;
}

module.exports = async (req, res) => {
  const raw = String((req.query && req.query.code) || "").toUpperCase();
  const code = CODE_RE.test(raw) ? raw : null;
  const room = code ? await fetchPreview(code) : null;
  const host = req.headers["x-forwarded-host"] || req.headers.host || "buds-join.vercel.app";
  const origin = `https://${host}`;
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  // Short: rooms fill up and end. Previews stay fresh enough.
  res.setHeader("Cache-Control", "public, max-age=0, s-maxage=30");
  res.status(code && !room ? 404 : 200).send(page({ code, room, origin }));
};
