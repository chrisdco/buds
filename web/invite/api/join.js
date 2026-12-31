// The page an invite link opens: https://buds-join.vercel.app/join/CODE.
//
// Server-rendered so WhatsApp's link preview (Open Graph) names the trip.
// Room details come from the public invite-preview edge function, which
// returns only the room name, mode, destination label, host's first name
// and head count. No keys live here.
//
// With Buds installed the link opens the app before this page is seen. Here,
// "Open in Buds" is an Android intent: the app if it's there, otherwise the
// newest APK. "Join in browser" and "Just watch" go to the live page
// (api/watch.js), when the host allows them.

const PREVIEW_URL = "https://dswnnnzejegixtzlfpwn.supabase.co/functions/v1/invite-preview";
const APK_URL = require("../lib/apk");
const MARK = require("../lib/mark");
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

// Two buds on their way: the live page in miniature.
const MAP_ART = `<svg class="map" viewBox="0 0 320 210" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
  <path d="M-60 168H380M-60 96H380M-60 28H380M52-40V260M150-40V260M238-40V260" stroke="#fff" stroke-width="11"/>
  <path d="M-60 132H52M150 132H238M194 96V168M100 28V96" stroke="#fff" stroke-width="6"/>
  <path class="trail" pathLength="1" d="M52 168H150V96H238V58" fill="none" stroke="#276EF1" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
  <rect x="224" y="32" width="28" height="28" rx="7" fill="#000"/><rect x="233" y="41" width="10" height="10" rx="2" fill="#fff"/>
  <g class="bud two"><circle r="15" fill="#1D9E75" stroke="#fff" stroke-width="4"/><circle cx="-4.5" cy="-1" r="2.2" fill="#fff"/><circle cx="4.5" cy="-1" r="2.2" fill="#fff"/></g>
  <g class="bud"><circle r="15" fill="#276EF1" stroke="#fff" stroke-width="4"/><circle cx="-4.5" cy="-1" r="2.2" fill="#fff"/><circle cx="4.5" cy="-1" r="2.2" fill="#fff"/></g>
</svg>`;

/** The buttons: what each device can do, best first. */
function actions({ code, room, appLink }) {
  const join = (primary) => `<a class="btn${primary ? " primary" : ""}" href="/trip/${esc(code)}">Join in browser</a>`;
  const watch = (primary) => `<a class="btn${primary ? " primary" : ""}" href="/watch/${esc(code)}">Just watch</a>`;
  const host = esc(room.host || "the host");
  // Share live: following someone needs no app, so the browser comes first.
  const follow = room.mode === "solo" && room.webView;
  const open = `<a class="btn${follow ? "" : " primary"}" href="${esc(appLink)}">Open in Buds</a>`;
  return `<div class="android">
      ${follow ? watch(true) + open : open + (room.webJoin ? join(false) : room.webView ? watch(false) : "")}
      <p class="note">${follow ? "Nothing to install. You don't share your location." : room.webJoin ? "The app keeps sharing when your phone is locked." : "No app yet? The button gets it for you."}<br>Trip code ${esc(code)}${room.webJoin && room.webView ? ` · <a href="/watch/${esc(code)}">Just watch</a>` : ""}</p>
    </div>
    <div class="ios">
      ${room.webJoin ? join(true) : ""}${room.webView ? watch(!room.webJoin) : ""}
      <p class="note">${
        room.webJoin || room.webView
          ? "Nothing to install"
          : `Buds is only on Android for now. Ask ${host} to turn on “Join from a browser” in the trip’s settings, then open this link again.`
      }</p>
    </div>
    <div class="desktop">
      ${room.webView ? watch(true) : ""}
      <p class="note">${room.webJoin || !room.webView ? "To join and share where you are, open this link on your phone." : "Nothing to install"}</p>
    </div>`;
}

function page({ code, room, origin }) {
  const title = room ? headline(room) : code ? "Join a trip on Buds" : "Buds";
  const sub = room
    ? `${MODE_LINE[room.mode] || "Trip"} · ${room.buds} ${room.buds === 1 ? "bud" : "buds"} on the ${room.mode === "solo" ? "map" : "way"}`
    : code
      ? "This invite has ended or the code is wrong. Ask for a new link."
      : "See your group on one map until everyone arrives.";
  const appLink = code
    ? `intent://join/${code}${room?.mode === "solo" ? "?watch=1" : ""}#Intent;scheme=buds;package=${PACKAGE};S.browser_fallback_url=${encodeURIComponent(APK_URL)};end`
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
<link rel="preload" href="/site/inter-600.woff2" as="font" type="font/woff2" crossorigin>
<meta name="theme-color" content="#FFFFFF">
<style>
  @font-face { font-family: Inter; font-weight: 400; src: url(/site/inter-400.woff2) format("woff2"); font-display: swap; }
  @font-face { font-family: Inter; font-weight: 600; src: url(/site/inter-600.woff2) format("woff2"); font-display: swap; }
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body { margin: 0; background: #fff; color: #000; font: 400 16px/1.45 Inter, system-ui, sans-serif; -webkit-font-smoothing: antialiased; }
  main { min-height: 100vh; min-height: 100dvh; max-width: 440px; margin: 0 auto; display: flex; flex-direction: column;
    padding: 24px 24px calc(24px + env(safe-area-inset-bottom)); }
  .mark { height: 24px; width: auto; align-self: flex-start; display: block; }
  h1 { font-size: 36px; line-height: 1.12; font-weight: 600; letter-spacing: -0.025em; margin: 40px 0 10px; text-wrap: balance; overflow-wrap: anywhere; }
  .sub, .note { color: #5E5E5E; margin: 0; }
  .map { flex: 1 1 auto; min-height: 150px; max-height: 300px; width: 100%; margin: 28px 0; border-radius: 20px; background: #F3F3F3; display: block; }
  .go { margin-top: auto; }
  .btn { display: block; text-align: center; text-decoration: none; border-radius: 999px; padding: 17px 20px; font-weight: 600;
    margin-top: 10px; background: #F0F0F0; color: #000; transition: transform .12s cubic-bezier(.23,1,.32,1); }
  .btn.primary { background: #000; color: #fff; }
  .btn:active { transform: scale(.98); }
  :focus-visible { outline: 2px solid #276EF1; outline-offset: 3px; }
  .note { font-size: 14px; text-align: center; margin-top: 16px; }
  .note a { color: #000; font-weight: 600; }
  @media (hover: hover) { .btn:hover { background: #E4E4E4; } .btn.primary:hover { background: #2A2A2A; } }
  @media (min-width: 720px) { body { background: #F3F3F3; } main { min-height: 0; margin: 7vh auto; background: #fff; border-radius: 28px; padding: 32px; } .map { height: 230px; } }
  /* One page for everyone (it's cached), so the page picks what fits. */
  .ios, .desktop { display: none; }
  .is-ios .android, .is-desktop .android { display: none; }
  .is-ios .ios, .is-desktop .desktop { display: block; }
  .trail { stroke-dasharray: 1; stroke-dashoffset: 1; animation: draw 1.4s .25s cubic-bezier(.4,0,.2,1) forwards; }
  .bud { offset-path: path("M52 168H150V96H238V58"); animation: ride 1.4s .25s cubic-bezier(.4,0,.2,1) both; }
  .bud.two { animation-name: ride-two; }
  @keyframes draw { to { stroke-dashoffset: 0; } }
  @keyframes ride { from { offset-distance: 0%; } to { offset-distance: 62%; } }
  @keyframes ride-two { from { offset-distance: 0%; } to { offset-distance: 36%; } }
  .bud { offset-rotate: 0deg; }
  @media (prefers-reduced-motion: reduce) { .trail, .bud { animation-duration: 1ms; animation-delay: 0s; } }
</style>
<script>
  (function () {
    var n = navigator, ua = n.userAgent;
    // An iPad says it's a Mac, but a Mac has no touch screen.
    var ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && n.maxTouchPoints > 1);
    if (ios) document.documentElement.className = "is-ios";
    else if (!/Android/i.test(ua)) document.documentElement.className = "is-desktop";
  })();
</script>
</head>
<body>
<main>
  ${MARK}
  <h1>${esc(title)}</h1>
  <p class="sub">${esc(sub)}</p>
  ${room ? MAP_ART : ""}
  <div class="go">${code && !room ? `<a class="btn android" href="${esc(APK_URL)}">Get Buds for Android</a>` : room ? actions({ code, room, appLink }) : `<a class="btn primary android" href="${esc(APK_URL)}">Get Buds for Android</a>`}</div>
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
