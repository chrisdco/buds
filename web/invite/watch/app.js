// A Buds trip in a browser (docs/web-plan.md): join it and share your location
// while the page is open (/trip/CODE), or only watch (/watch/CODE).
//
// Signs in anonymously, joins with join_room(code, name, 'web_traveler' or
// 'viewer'), then does what the app does: a snapshot for the start and the
// private room channel for live ticks and changes. The server decides who may
// send. No trail is kept, only where people are now.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.108.1";

const { code, share, supabaseUrl, publishableKey, apkUrl } = window.BUDS;
const view = document.getElementById("view");
const say = document.getElementById("say");
// So a reload, or opening the link again, is still you and not a second
// "Sam" on everyone's map. Forgotten when you leave or the trip ends.
const SAVED_KEY = "buds-trip";
const saved = (() => {
  try {
    const v = JSON.parse(localStorage.getItem(SAVED_KEY));
    return v?.code === code && typeof v.name === "string" ? v : null;
  } catch {
    return null;
  }
})();
const android = /Android/i.test(navigator.userAgent);

const PALETTE = ["#F94144", "#F3722C", "#F8961E", "#F9C74F", "#90BE6D", "#43AA8B", "#577590", "#9B5DE5", "#F15BB5", "#00BBF9"];
// Black letters on the light ones: white on yellow can't be read.
const DARK = new Set(["#F94144", "#577590", "#9B5DE5"]);
const inkOn = (color) => (DARK.has(color) ? "#FFFFFF" : "#000000");
// Same hash as the app (colorForUser), so a person has one colour everywhere.
function colorFor(userId) {
  let h = 0;
  for (let i = 0; i < userId.length; i++) h = (h * 31 + userId.charCodeAt(i)) | 0;
  return PALETTE[Math.abs(h) % PALETTE.length];
}

// Kept in step with src/features/room/statuses.ts.
const STATUS = {
  fuel: "Need fuel", puncture: "Puncture", breakdown: "Breakdown",
  break: "Taking a break", food: "Food stop", washroom: "Washroom",
  traffic: "Stuck in traffic", late: "Running late",
  lost: "Lost the group", waiting: "Waiting here", parking: "Can't find parking", here_where: "Here, where are you?",
  battery: "Low battery", network: "Bad network",
};
const STATUS_TTL_MS = 30 * 60_000;

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

let shown = "";
/** Only when it changed: a redraw would take the focus from a button. */
function show(html) {
  if (html === shown) return;
  shown = html;
  view.innerHTML = html;
}

function message(title, body) {
  show(`<div class="end"><h1>${esc(title)}</h1>${body ? `<p class="dim">${esc(body)}</p>` : ""}
  <a class="btn" href="/join/${esc(code)}">Back to the invite</a></div>`);
}

const ERRORS = {
  web_view_off: ["Watching isn't on", "The host hasn't turned on watching in a browser for this trip. Ask them to, then open the link again."],
  web_join_off: ["Joining from a browser is off", "The host hasn't turned it on for this trip. Ask them to, or join with the Buds app on Android."],
  bad_code: ["This trip has ended", "Or the link is wrong. Ask for a new one."],
  room_ended: ["This trip has ended", null],
  room_locked: ["This trip is locked", "The host has closed it to new people."],
  room_full: share ? ["This trip is full", "Ask the host to make room for you."] : ["Too many people watching", "Up to 10 can watch at once. Try again later."],
  kicked: ["You were removed", "The host removed you from this trip."],
  bad_display_name: ["Check your name", "Use up to 24 characters."],
};

function fail(error) {
  const [t, b] = ERRORS[error] || ["Couldn't open the trip", "Check your connection and try again."];
  message(t, b);
}

// ---------------------------------------------------------------- state

const state = {
  room: null,
  me: null,
  leaving: null, // why, when it was your own tap: the server's notice can come first
  role: null, // "traveler" (sharing) or "viewer"
  members: new Map(), // userId -> { row, pos }
  dests: [],
  offsetMs: 0, // server - local
  ended: false,
};

const serverNow = () => Date.now() + state.offsetMs;

function applyMember(row) {
  if (!row) return;
  if (row.user_id === state.me) {
    if (row.left_at || row.kicked) return end(row.kicked ? "kicked" : (state.leaving ?? "dropped"));
  }
  if (row.left_at || row.kicked || row.role !== "traveler") {
    state.members.delete(row.user_id);
    return;
  }
  const prev = state.members.get(row.user_id);
  const dbPos =
    row.last_lat != null && row.last_lng != null
      ? { lat: row.last_lat, lng: row.last_lng, speed: row.last_speed, at: row.last_seen_at ? Date.parse(row.last_seen_at) : 0 }
      : null;
  const pos = prev?.pos && (!dbPos || prev.pos.at >= dbPos.at) ? prev.pos : dbPos;
  state.members.set(row.user_id, { row, pos });
}

function applyTick(t) {
  if (!t || typeof t.u !== "string" || typeof t.la !== "number" || typeof t.ln !== "number") return;
  const m = state.members.get(t.u);
  if (!m) return; // unknown or not a traveler
  if (m.pos && m.pos.at > t.t) return;
  m.pos = { lat: t.la, lng: t.ln, speed: typeof t.s === "number" ? t.s : null, at: t.t };
}

function applyDest(op, rec, old) {
  if (op === "DELETE") state.dests = state.dests.filter((d) => d.id !== old?.id);
  else if (rec) state.dests = [...state.dests.filter((d) => d.id !== rec.id), rec];
}

function applyRoom(room) {
  if (!room) return;
  state.room = room;
  const watching = state.role === "viewer";
  if (room.status !== "active") end("ended");
  else if (watching && room.settings?.web_view !== true) end("off");
}

// ---------------------------------------------------------------- geometry

function distanceM(a, b) {
  const R = 6371000;
  const toRad = (x) => (x * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

function km(m) {
  return m < 950 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(m < 10_000 ? 1 : 0)} km`;
}

function destFor(m) {
  const own = state.dests.find((d) => d.member_id === m.row.id);
  if (own) return own;
  const room = state.dests.find((d) => d.member_id == null);
  if (room) return room;
  // Convoy: the leader's destination is everyone's.
  const leader = state.room?.mode === "leader" && state.room.leader_id
    ? state.members.get(state.room.leader_id)
    : null;
  return leader ? state.dests.find((d) => d.member_id === leader.row.id) : undefined;
}

function ago(ms) {
  const mins = Math.floor(ms / 60_000);
  if (mins < 1) return "now";
  if (mins < 60) return `${mins} min ago`;
  return `${Math.floor(mins / 60)} h ago`;
}

function statusOf(row) {
  const s = row.status;
  if (!s || typeof s !== "object" || typeof s.at !== "string") return null;
  if (serverNow() - Date.parse(s.at) > STATUS_TTL_MS) return null;
  if (s.k === "custom") return s.text || null;
  const label = STATUS[s.k];
  if (!label) return null;
  return s.k === "late" && s.mins ? `${label} · ${s.mins} min` : label;
}

const AWAY_MS = 2 * 60_000;
const isAway = (m) => !m.row.arrived_at && (!m.pos || serverNow() - m.pos.at > AWAY_MS);

/** Between route requests the numbers still go down: by the share of the way done since. */
function shareLeft(route, pos, dest) {
  const from = distanceM(route, dest);
  return from > 0 ? Math.min(1, distanceM(pos, dest) / from) : 1;
}

/** Under a name, and on the right. Minutes only when a road route gave them. */
function lineOf(m) {
  if (m.row.arrived_at) return { sub: "", value: "Arrived" };
  if (!m.pos) return { sub: m.row.user_id === state.me ? geoLine() : "No location yet", value: "" };
  const age = serverNow() - m.pos.at;
  const dest = destFor(m);
  const route = routes.get(m.row.user_id);
  const part = dest && route?.dest === dest.id ? shareLeft(route, m.pos, dest) : 1;
  const left = dest ? (route?.dest === dest.id ? route.distanceM * part : distanceM(m.pos, dest)) : null;
  if (!m.row.sharing) return { sub: "Sharing paused", value: left != null ? km(left) : "" };
  if (age > AWAY_MS) return { sub: `${m.row.via_web ? "Paused, seen" : "Seen"} ${ago(age)}`, value: left != null ? km(left) : "" };
  if (left == null) return { sub: "Live", value: "" };
  if (route?.dest !== dest.id) return { sub: "Live", value: km(left) };
  return { sub: `${km(left)} left`, value: minutes(route.durationS * part) };
}

function minutes(s) {
  const min = Math.max(1, Math.round(s / 60));
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`;
}

// ---------------------------------------------------------------- routes

const routes = new Map(); // userId -> { dest, durationS, distanceM, coords, lat, lng, at }
let routing = false;

/** Road times from the app's own route service: again after real movement. */
async function refreshRoutes() {
  if (routing || state.ended || document.hidden) return;
  routing = true;
  try {
    for (const [uid, m] of [...state.members]) {
      const dest = destFor(m);
      if (!dest || !m.pos || m.row.arrived_at) {
        routes.delete(uid);
        continue;
      }
      const old = routes.get(uid);
      const age = old ? Date.now() - old.at : Infinity;
      const moved = old ? distanceM(old, m.pos) : Infinity;
      // The app's pace (routeManager.ts): people come here on mobile data.
      const fresh = uid === state.me ? 120_000 : 300_000;
      if (old?.dest === dest.id && (age < fresh || moved < 150)) continue;
      const { data } = await supabase.functions.invoke("route", {
        body: { from: { lat: m.pos.lat, lng: m.pos.lng }, to: { lat: dest.lat, lng: dest.lng } },
      });
      if (state.ended) return;
      if (data && Number.isFinite(data.durationS) && Array.isArray(data.coords)) {
        routes.set(uid, { dest: dest.id, durationS: data.durationS, distanceM: data.distanceM, coords: data.coords, lat: m.pos.lat, lng: m.pos.lng, at: Date.now() });
      } else if (old?.dest !== dest.id) {
        routes.delete(uid);
      }
    }
  } catch {
    // Distances still show; the next pass tries again.
  } finally {
    routing = false;
  }
  drawMap();
  render();
}

function drawRoutes() {
  const source = map.getSource("routes");
  if (!source) return;
  source.setData({
    type: "FeatureCollection",
    features: [...routes].filter(([uid]) => !state.members.get(uid)?.row.arrived_at).map(([uid, r]) => ({
      type: "Feature",
      properties: { color: colorFor(uid), mine: uid === state.me },
      geometry: { type: "LineString", coordinates: r.coords },
    })),
  });
}

// ---------------------------------------------------------------- map

let map = null;
const markers = new Map(); // userId -> maplibregl.Marker
const destMarkers = new Map();
let fitted = false;

function initMap() {
  map = new window.maplibregl.Map({
    container: "map",
    style: "/watch/style-light.json",
    center: [78.9, 20.6],
    zoom: 3,
    attributionControl: { compact: true },
  });
  map.on("load", () => {
    map.addSource("routes", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
    const line = (id, paint) =>
      map.addLayer({ id, type: "line", source: "routes", layout: { "line-cap": "round", "line-join": "round", "line-sort-key": ["case", ["get", "mine"], 1, 0] }, paint });
    line("routes-edge", { "line-color": "#FFFFFF", "line-width": 8 });
    line("routes-line", { "line-color": ["get", "color"], "line-width": 5 });
    drawMap();
  });
}

function faceEl(userId, name) {
  const el = document.createElement("div");
  el.className = "face";
  el.style.background = colorFor(userId);
  el.style.color = inkOn(colorFor(userId));
  el.textContent = initial(name);
  el.title = name;
  return el;
}

function drawMap() {
  if (!map) return;
  drawRoutes();
  const seen = new Set();
  const pts = [];
  for (const [uid, m] of state.members) {
    if (!m.pos) continue;
    seen.add(uid);
    pts.push([m.pos.lng, m.pos.lat]);
    let mk = markers.get(uid);
    if (!mk) {
      mk = new window.maplibregl.Marker({ element: faceEl(uid, m.row.display_name) });
      mk.setLngLat([m.pos.lng, m.pos.lat]).addTo(map);
      markers.set(uid, mk);
    } else {
      mk.setLngLat([m.pos.lng, m.pos.lat]);
    }
    mk.getElement().classList.toggle("stale", isAway(m));
  }
  for (const [uid, mk] of markers) {
    if (!seen.has(uid)) {
      mk.remove();
      markers.delete(uid);
    }
  }
  const dseen = new Set();
  for (const d of state.dests) {
    dseen.add(d.id);
    pts.push([d.lng, d.lat]);
    if (!destMarkers.has(d.id)) {
      const el = document.createElement("div");
      el.className = "dest";
      el.title = d.label;
      destMarkers.set(d.id, new window.maplibregl.Marker({ element: el }).setLngLat([d.lng, d.lat]).addTo(map));
    }
  }
  for (const [id, mk] of destMarkers) {
    if (!dseen.has(id)) {
      mk.remove();
      destMarkers.delete(id);
    }
  }
  if (!fitted && pts.length) {
    fitted = true;
    fitTo(pts);
  }
}

function fitTo(pts) {
  if (pts.length === 1) {
    map.jumpTo({ center: pts[0], zoom: 14 });
    return;
  }
  const b = new window.maplibregl.LngLatBounds(pts[0], pts[0]);
  for (const p of pts) b.extend(p);
  // The sheet covers the bottom on a phone and the left on a computer.
  const box = document.getElementById("panel").getBoundingClientRect();
  const wide = window.innerWidth >= 720;
  map.fitBounds(b, { padding: { top: 70, left: wide ? box.right + 50 : 50, right: 50, bottom: wide ? 50 : box.height + 40 }, maxZoom: 15, duration: 0 });
}

// ---------------------------------------------------------------- panel

function render() {
  if (state.ended || !state.room) return;
  const eta = (m) => (m.row.arrived_at ? Infinity : (routes.get(m.row.user_id)?.durationS ?? 1e9));
  const list = [...state.members.values()].sort((a, b) =>
    eta(a) - eta(b) || a.row.display_name.localeCompare(b.row.display_name),
  );
  const roomDest = state.dests.find((d) => d.member_id == null);
  const arrived = list.filter((m) => m.row.arrived_at).length;
  const title = roomDest?.label || state.room.name;
  show(`<div class="head"><div><h1>${esc(title)}</h1>
    <p class="dim">${list.length ? (roomDest ? `${arrived} of ${list.length} arrived` : `${list.length} on the map`) : "Waiting for people to share"}</p></div>
    ${roomDest ? `<a class="chip" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${Number(roomDest.lat)},${Number(roomDest.lng)}">Directions</a>` : ""}</div>
  <ul class="members">${list
    .map((m) => {
      const status = statusOf(m.row);
      const { sub, value } = lineOf(m);
      const uid = m.row.user_id;
      const name = esc(m.row.display_name);
      return `<li${isAway(m) ? ` class="away"` : ""}><button type="button" data-u="${esc(uid)}">
        <span class="initial" style="background:${colorFor(uid)};color:${inkOn(colorFor(uid))}" aria-hidden="true">${esc(initial(m.row.display_name))}</span>
        <span class="who"><span class="name">${name}${uid === state.me ? " (you)" : ""}</span>
        ${sub ? `<span class="dim">${esc(sub)}</span>` : ""}${status ? `<span class="pill">${esc(status)}</span>` : ""}</span>
        <span class="value">${esc(value)}</span>
      </button></li>`;
    })
    .join("")}</ul>
  ${footer()}`);
}

const initial = (name) => ([...(name || "?").trim()][0] || "?").toUpperCase();

/** Your own part: what is being shared, and the way to change it. */
function footer() {
  if (state.role === "viewer") {
    return `<div class="foot"><p class="dim">You're watching. Nobody sees where you are.</p>
    <div class="row">${state.room.settings?.web_join === true ? `<button class="btn primary" type="button" data-do="join">Share location</button>` : ""}
    <button class="btn" type="button" data-do="leave">Leave</button></div></div>`;
  }
  const app = android ? ` <button class="link" type="button" data-do="app">Get the app</button> to keep going.` : "";
  const [note, main] = geo.on
    ? [geo.problem ? esc(geo.problem) : `Stops when you lock your phone or leave this page.${app}`, `<button class="btn" type="button" data-do="stop">Stop sharing</button>`]
    : [geo.problem ? esc(geo.problem) : "You're not sharing. Others see where you last were.", `<button class="btn primary" type="button" data-do="share">Share location</button>`];
  return `<div class="foot"><p class="dim">${note}</p><div class="row">${main}<button class="btn" type="button" data-do="leave">Leave</button></div></div>`;
}

view.addEventListener("click", (e) => {
  const btn = e.target.closest("button");
  if (!btn || !map) return;
  const act = ACTIONS[btn.dataset.do];
  if (act) {
    btn.disabled = true; // one tap, one go; the redraw brings it back
    void act().finally(() => {
      btn.disabled = false;
    });
    return;
  }
  const m = state.members.get(btn.dataset.u);
  if (m?.pos) map.easeTo({ center: [m.pos.lng, m.pos.lat], zoom: Math.max(map.getZoom(), 14) });
});

// ---------------------------------------------------------------- your location

// The app's rules (src/services/location): vague and impossible fixes are
// dropped, and sending slows down with you.
const MAX_ACCURACY_M = 100;
const MAX_SPEED_MS = 70;
const geo = { on: false, watch: null, last: null, sent: null, savedAt: 0, problem: null, jumps: 0, near: null, lock: null };

const geoLine = () => (geo.on && !geo.problem ? "Finding your location" : "Not sharing");

function onFix(p) {
  if (!geo.on || state.ended) return;
  const c = p.coords;
  const fix = { lat: c.latitude, lng: c.longitude, a: c.accuracy, h: c.heading, s: c.speed, at: Date.now() };
  if (fix.a > MAX_ACCURACY_M) {
    if (!geo.last) problem("Your phone only gives a rough location. Turn on precise location for this browser, or step outside.");
    return;
  }
  if (geo.last && distanceM(geo.last, fix) / Math.max(1, (fix.at - geo.last.at) / 1000) > MAX_SPEED_MS && ++geo.jumps < 3) return;
  geo.jumps = 0;
  if (!Number.isFinite(fix.s) && geo.last && fix.at > geo.last.at) fix.s = distanceM(geo.last, fix) / ((fix.at - geo.last.at) / 1000);
  geo.last = fix;
  problem(null);
  const me = state.members.get(state.me);
  if (me) me.pos = { lat: fix.lat, lng: fix.lng, speed: fix.s, at: serverNow() };
  if (!routes.has(state.me)) void refreshRoutes();
  sendFix(fix);
  checkArrival();
  drawMap();
}

function sendFix(fix) {
  const speed = Number.isFinite(fix.s) ? fix.s : 0;
  const since = geo.sent ? fix.at - geo.sent.at : Infinity;
  if (since < (speed >= 7 ? 2_500 : speed >= 0.7 ? 4_000 : 20_000)) return;
  if (since < 30_000 && distanceM(geo.sent, fix) < Math.max(8, fix.a / 2)) return;
  geo.sent = fix;
  const tick = { v: 1, u: state.me, t: Math.round(serverNow()), la: +fix.lat.toFixed(5), ln: +fix.lng.toFixed(5), a: Math.round(fix.a), st: speed >= 0.7 ? "mv" : "st" };
  if (Number.isFinite(fix.h)) tick.h = Math.round(fix.h);
  if (Number.isFinite(fix.s)) tick.s = Math.round(fix.s * 10) / 10;
  if (live) void channel.send({ type: "broadcast", event: "loc", payload: tick });
  // For whoever opens the trip later. Not on every fix: it's a database write.
  if (fix.at - geo.savedAt < (live ? 60_000 : 20_000)) return;
  geo.savedAt = fix.at;
  void supabase
    .rpc("update_last_seen", { p_room_id: state.room.id, p_lat: fix.lat, p_lng: fix.lng, p_heading: fix.h ?? null, p_speed: fix.s ?? null })
    .then(({ data, error }) => {
      if (error) geo.savedAt = 0;
      else if (data?.error === "room_ended") end("ended");
    });
}

/** Ten seconds inside the circle, so driving past doesn't count. */
function checkArrival() {
  const me = state.members.get(state.me);
  const dest = me && destFor(me);
  if (!geo.on || !geo.last || !dest || me.row.arrived_at || state.room.settings?.web_join !== true) return;
  const radius = Number(state.room.settings?.arrival_radius_m) || 75;
  if (Date.now() - geo.last.at > 60_000 || distanceM(geo.last, dest) > radius) {
    geo.near = null;
    return;
  }
  geo.near ??= Date.now();
  if (Date.now() - geo.near < 10_000) return;
  geo.near = null;
  void supabase.rpc("mark_arrived", { p_room_id: state.room.id }).then(({ data }) => {
    if (data?.member) applyMember(data.member);
    render();
  });
}

function problem(text) {
  if (geo.problem === text) return;
  geo.problem = text;
  if (text) say.textContent = text;
  render();
}

function onGeoError(e) {
  if (!geo.on) return;
  if (e.code !== 1) {
    // No fix yet, or lost for a moment: the watch keeps trying.
    if (!geo.last) problem("Still looking for your location. It's quicker outside or by a window.");
    return;
  }
  void stopSharing().then(() =>
    problem("Location is blocked for this page. Allow it in your browser's settings for this site. Opened from another app? Open the link in Chrome or Safari."),
  );
}

function watchGeo() {
  if (geo.watch != null) navigator.geolocation.clearWatch(geo.watch);
  geo.watch = navigator.geolocation.watchPosition(onFix, onGeoError, { enableHighAccuracy: true, maximumAge: 2_000, timeout: 20_000 });
  // The page only shares while it's awake, so it asks the screen to stay on.
  void navigator.wakeLock?.request("screen").then(
    (lock) => {
      if (geo.on) geo.lock = lock;
      else void lock.release();
    },
    () => {},
  );
}

async function startSharing() {
  if (!navigator.geolocation) return problem("This browser can't share a location. Open the link in Chrome or Safari.");
  geo.on = true;
  geo.problem = null;
  geo.sent = null;
  geo.savedAt = 0;
  watchGeo();
  await setSharing(true);
}

async function stopSharing() {
  geo.on = false;
  geo.problem = null;
  geo.last = null;
  if (geo.watch != null) navigator.geolocation.clearWatch(geo.watch);
  geo.watch = null;
  void geo.lock?.release().catch(() => {});
  geo.lock = null;
  if (!state.ended) await setSharing(false);
}

async function setSharing(on) {
  const me = state.members.get(state.me);
  if (me) me.row = { ...me.row, sharing: on };
  render();
  track();
  await supabase.rpc("set_sharing", { p_room_id: state.room.id, p_sharing: on });
}

/** Tells the others you're here, and whether the page is on screen. */
function track() {
  if (!live || state.role !== "traveler") return;
  const me = state.members.get(state.me);
  void channel.track({ v: 1, name: me?.row.display_name ?? "", role: "traveler", sharing: geo.on, appState: document.hidden ? "bg" : "fg", dev: "web" });
}

document.addEventListener("visibilitychange", () => {
  if (state.ended || !state.room) return;
  track();
  if (document.hidden) return;
  // Phones stop the location and the connection behind a locked screen.
  if (geo.on) watchGeo();
  void snapshot().then(() => {
    drawMap();
    render();
    void refreshRoutes();
  });
});

/** Stopped stays stopped: a reload must not start sharing again by itself. */
function rememberOff(off) {
  const v = readSaved();
  if (v) localStorage.setItem(SAVED_KEY, JSON.stringify({ ...v, off }));
}

const ACTIONS = {
  share: () => {
    rememberOff(false);
    return startSharing();
  },
  stop: () => {
    rememberOff(true);
    return stopSharing();
  },
  join: async () => {
    const name = readSaved()?.name;
    if (!name || !(await enter(name, "traveler"))) return;
    await snapshot();
    await connect();
    await startSharing();
  },
  leave: async () => {
    state.leaving = "left";
    await supabase.rpc("leave_room", { p_room_id: state.room.id });
    end("left");
  },
  // Off the map here first, so installing doesn't put you on it twice.
  app: async () => {
    state.leaving = "app";
    await supabase.rpc("leave_room", { p_room_id: state.room.id });
    end("app");
    location.href = apkUrl;
  },
};

// ---------------------------------------------------------------- session

let supabase = null;
let channel = null;
let live = false; // the channel is up
let timer = null;

function end(why) {
  if (state.ended) return;
  state.ended = true;
  clearInterval(timer);
  void stopSharing();
  routes.clear();
  if (map) drawRoutes();
  if (channel) supabase.removeChannel(channel);
  for (const mk of markers.values()) mk.remove();
  markers.clear();
  // Drop the anonymous session: nothing stays in this browser.
  localStorage.removeItem(SAVED_KEY);
  void supabase?.auth.signOut().catch(() => {});
  if (why === "kicked") fail("kicked");
  else if (why === "left") message("You've left the trip", "You're off everyone's map.");
  else if (why === "app") message("Getting Buds", "You're off the map here. Once it's installed, open your invite link again.");
  else if (why === "off") message("Watching was turned off", "The host stopped sharing this trip with browsers.");
  else if (why === "dropped") message("You're off this trip", "The host turned off joining from a browser, or you left in another tab.");
  else message("This trip has ended", state.role === "viewer" ? "Thanks for keeping an eye on everyone." : "Nobody sees your location any more.");
}

async function snapshot() {
  const { data, error } = await supabase.rpc("get_room_snapshot", { p_room_id: state.room.id });
  if (error || !data || data.ok === false) {
    // Not a member any more: dropped, removed, or the room is gone.
    if (data && data.ok === false) end(data.error === "kicked" ? "kicked" : "ended");
    return false;
  }
  if (typeof data.server_now_ms === "number") state.offsetMs = data.server_now_ms - Date.now();
  applyRoom(data.room);
  if (state.ended) return false;
  // Kept, not cleared: a live position is newer than the saved one.
  const rows = data.members || [];
  for (const uid of state.members.keys()) if (!rows.some((r) => r.user_id === uid)) state.members.delete(uid);
  for (const row of rows) applyMember(row);
  state.dests = data.destinations || [];
  return true;
}

async function connect() {
  await supabase.realtime.setAuth();
  if (channel) await supabase.removeChannel(channel);
  channel = supabase.channel(`room:${state.room.id}`, {
    config: { private: true, broadcast: { self: false, ack: false }, presence: { key: state.me } },
  });
  channel.on("broadcast", { event: "loc" }, ({ payload }) => {
    applyTick(payload);
    drawMap();
  });
  channel.on("broadcast", { event: "member_change" }, ({ payload }) => {
    applyMember(payload?.record);
    drawMap();
    render();
  });
  channel.on("broadcast", { event: "room_change" }, ({ payload }) => {
    applyRoom(payload?.record);
    render();
  });
  channel.on("broadcast", { event: "dest_change" }, ({ payload }) => {
    applyDest(payload?.operation, payload?.record, payload?.old_record);
    drawMap();
    render();
    void refreshRoutes();
  });
  channel.subscribe(async (status) => {
    if (state.ended) return;
    live = status === "SUBSCRIBED";
    track();
    // After a drop, catch up from the server (and learn if we were removed).
    if (status === "SUBSCRIBED" && (await snapshot())) {
      drawMap();
      render();
    }
  });
}

function readSaved() {
  try {
    return JSON.parse(localStorage.getItem(SAVED_KEY));
  } catch {
    return null;
  }
}

/** Joins as a traveler or a viewer. False when the server says no. */
async function enter(name, role) {
  const { data, error } = await supabase.rpc("join_room", { p_code: code, p_display_name: name, p_role: role === "traveler" ? "web_traveler" : "viewer" });
  if (error || !data) return fail("network"), false;
  if (!data.ok) {
    if (data.error !== "network") localStorage.removeItem(SAVED_KEY);
    return fail(data.error), false;
  }
  state.room = data.room;
  state.me = data.member.user_id;
  state.role = data.member.role === "viewer" ? "viewer" : "traveler";
  localStorage.setItem(SAVED_KEY, JSON.stringify({ code, name, role: state.role, off: saved?.off === true }));
  return true;
}

async function start(name, role) {
  show(`<p class="dim">Joining…</p>`);
  supabase = createClient(supabaseUrl, publishableKey, {
    auth: { storage: window.localStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  });
  const { data: sess } = await supabase.auth.getSession();
  if (!sess.session) {
    const { error } = await supabase.auth.signInAnonymously();
    if (error) return error.status === 429 ? message("Too many people joining at once", "Try again in a minute.") : fail("auth");
  }
  if (!(await enter(name, role))) return;

  initMap();
  if (!(await snapshot())) return;
  render();
  await connect();
  if (role === "traveler" && !saved?.off) await startSharing();
  void refreshRoutes();
  // Ages, ETAs and expiring statuses move on their own; re-check the room
  // now and then in case a drop notice was missed.
  let n = 0;
  timer = setInterval(async () => {
    if (state.ended || document.hidden) return;
    if (++n % 12 === 0) await snapshot();
    // A phone lying still may report nothing: ask, so others know you're here.
    if (geo.on && geo.last && Date.now() - geo.last.at > 25_000) {
      navigator.geolocation.getCurrentPosition(onFix, () => {}, { enableHighAccuracy: true, maximumAge: 0, timeout: 15_000 });
    }
    checkArrival();
    drawMap();
    render();
    if (n % 3 === 0) void refreshRoutes();
  }, 5_000);
}

function askName(preview) {
  const whose = preview?.host ? `${preview.host}'s trip` : "this trip";
  show(`<h1>${esc(share ? `Join ${whose}` : `Watch ${whose}`)}</h1>
  <p class="dim">${preview?.dest ? `To ${esc(preview.dest)}. ` : ""}${
    share
      ? "Everyone on the trip sees your name and where you are while this page is open."
      : "See everyone live on a map. The host sees your name, nobody sees where you are."
  }</p>
  <form id="name-form">
    <label for="name">Your name</label>
    <input id="name" name="name" maxlength="24" autocomplete="given-name" value="${esc(saved?.name ?? "")}" required>
    <button class="btn primary" type="submit">${share ? "Join and share my location" : "Start watching"}</button>
  </form>`);
  document.getElementById("name-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const name = document.getElementById("name").value.trim().slice(0, 24);
    if (name) void start(name, share ? "traveler" : "viewer");
  });
}

async function main() {
  if (!code) return message("Check the link", "This link is incomplete.");
  if (!publishableKey) return message("Not set up yet", "Buds in a browser isn't available right now.");
  let preview = null;
  try {
    const r = await fetch(`${supabaseUrl}/functions/v1/invite-preview?code=${code}`);
    const body = await r.json();
    preview = body?.ok ? body.room : null;
  } catch {
    return fail("network");
  }
  if (!preview) return fail("bad_code");
  // Been here before: straight back in, as the same person. (Someone who was
  // watching and now opens the join link is asked first.)
  if (saved && (saved.role === "traveler" || !share)) return start(saved.name, saved.role);
  if (!(share ? preview.webJoin : preview.webView)) return fail(share ? "web_join_off" : "web_view_off");
  askName(preview);
}

void main();
