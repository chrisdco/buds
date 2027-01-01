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
const TITLE = document.title;
// So a reload, or opening the link again, is still you and not a second
// "Sam" on everyone's map. Forgotten when you leave or the trip ends.
// One note per trip: a second tab can be on another one.
const SAVED = "buds-trip:";
const SAVED_KEY = SAVED + code;
// Some apps open links in a browser of their own that keeps nothing; the trip
// still works there, a reload just asks your name again.
let kept = null; // the browser's own storage, when it has any
const store = (() => {
  try {
    localStorage.setItem("buds-check", "1");
    localStorage.removeItem("buds-check");
    return (kept = localStorage);
  } catch {
    const notes = new Map();
    return {
      get length() {
        return notes.size;
      },
      key: (i) => [...notes.keys()][i] ?? null,
      getItem: (k) => notes.get(k) ?? null,
      setItem: (k, v) => void notes.set(k, String(v)),
      removeItem: (k) => void notes.delete(k),
    };
  }
})();
// Which tab is sharing this trip. Two tabs are one person, so only one of
// them sends: the last one that started.
const TAB_KEY = `buds-tab:${code}`;
const TAB = Math.random().toString(36).slice(2);
store.removeItem("buds-trip"); // the one note for all trips, before 1 January 2027
const saved = (() => {
  try {
    const v = JSON.parse(store.getItem(SAVED_KEY));
    return v?.code === code && typeof v.name === "string" ? v : null;
  } catch {
    return null;
  }
})();
const android = /Android/i.test(navigator.userAgent);
// Instagram, Facebook and others show links in their own browser, which often
// can't give a page your location.
const inApp = /FBAN|FBAV|Instagram|Snapchat|musical_ly|BytedanceWebview|; wv\)/i.test(navigator.userAgent);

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
// Same as the app (membersStore.ts): an SOS nobody cleared stops showing.
const SOS_TTL_MS = 30 * 60_000;
/** How people travel (src/lib/travel.ts), and the road service's word for it. */
const TRAVEL = { car: "Car", two: "Two-wheeler", walk: "On foot" };
const PROFILE = { car: "drive", two: "drive", walk: "walk" };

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
  goes: new Map(), // userId -> how they travel, from presence
  sosSeen: new Set(), // SOS already said out loud, as "user:time"
  ended: false,
};

const serverNow = () => Date.now() + state.offsetMs;

function applyMember(row) {
  if (!row) return;
  if (row.user_id === state.me) {
    // Watchers are let go as the trip ends: the ending says it better.
    if (row.left_at && state.closing) return;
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
  // Your own switch is here; the row can be a moment behind it.
  if (row.user_id === state.me && geo.on != null && !geo.moved) row = { ...row, sharing: geo.on };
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
  if (room.status !== "active") tripEnded(room);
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

/** The regroup stop, while one is set (src/modes/stop.ts). */
function stopOf(room) {
  const s = room?.stop;
  if (!s || typeof s !== "object") return null;
  const lat = Number(s.lat);
  const lng = Number(s.lng);
  if (s.lat == null || s.lng == null || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  const label = typeof s.label === "string" && s.label.trim() ? s.label.trim() : "the stop";
  return { id: `stop:${lat},${lng}`, lat, lng, label };
}

/** Where someone is heading now: a regroup stop comes first. Arriving still means the destination. */
const targetFor = (m) => (!m.row.arrived_at && stopOf(state.room)) || destFor(m);

/** People asking for help right now, newest first. */
function sosNow() {
  return [...state.members.values()]
    .map((m) => ({ m, at: m.row.sos_at ? Date.parse(m.row.sos_at) : NaN }))
    .filter(({ at }) => Number.isFinite(at) && serverNow() - at < SOS_TTL_MS)
    .sort((a, b) => b.at - a.at);
}

const goOf = (uid) => state.goes.get(uid) ?? "car";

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
  const dest = targetFor(m);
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

const routes = new Map(); // userId -> { dest, go, durationS, distanceM, coords, lat, lng, at }
let routing = false;

/** Road times from the app's own route service: again after real movement. */
async function refreshRoutes() {
  if (routing || state.ended || document.hidden) return;
  routing = true;
  try {
    for (const [uid, m] of [...state.members]) {
      const dest = targetFor(m);
      const go = goOf(uid);
      if (!dest || !m.pos || m.row.arrived_at) {
        routes.delete(uid);
        continue;
      }
      const old = routes.get(uid);
      const age = old ? Date.now() - old.at : Infinity;
      const moved = old ? distanceM(old, m.pos) : Infinity;
      // The app's pace (routeManager.ts): people come here on mobile data.
      const fresh = uid === state.me ? 120_000 : 300_000;
      if (old?.dest === dest.id && old.go === go && (age < fresh || moved < 150)) continue;
      const { data } = await supabase.functions.invoke("route", {
        body: { from: { lat: m.pos.lat, lng: m.pos.lng }, to: { lat: dest.lat, lng: dest.lng }, profile: PROFILE[go] },
      });
      if (state.ended) return;
      if (data && Number.isFinite(data.durationS) && Array.isArray(data.coords)) {
        routes.set(uid, { dest: dest.id, go, durationS: data.durationS, distanceM: data.distanceM, coords: data.coords, lat: m.pos.lat, lng: m.pos.lng, at: Date.now() });
      } else if (old?.dest !== dest.id || old?.go !== go) {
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
let framed = 0; // how many people and places the view was fitted to
let touched = false; // moved by hand: leave it where it is

function initMap() {
  map = new window.maplibregl.Map({
    container: "map",
    style: "/watch/style-light.json",
    center: [78.9, 20.6],
    zoom: 3,
    attributionControl: { compact: true },
  });
  map.on("movestart", (e) => {
    if (e.originalEvent) touched = true;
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
  const calling = new Set(sosNow().map(({ m }) => m.row.user_id));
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
    mk.getElement().classList.toggle("sos", calling.has(uid));
  }
  for (const [uid, mk] of markers) {
    if (!seen.has(uid)) {
      mk.remove();
      markers.delete(uid);
    }
  }
  const dseen = new Set();
  const stop = stopOf(state.room);
  for (const d of stop ? [...state.dests, stop] : state.dests) {
    dseen.add(d.id);
    pts.push([d.lng, d.lat]);
    if (!destMarkers.has(d.id)) {
      const el = document.createElement("div");
      el.className = d.id === stop?.id ? "dest stop" : "dest";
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
  // Again when someone is new: your own location comes after the destination.
  if (!touched && pts.length > framed) {
    framed = pts.length;
    fitTo(pts);
  }
}

function fitTo(pts) {
  const b = new window.maplibregl.LngLatBounds(pts[0], pts[0]);
  for (const p of pts) b.extend(p);
  // The sheet covers the bottom on a phone and the left on a computer.
  const box = document.getElementById("panel").getBoundingClientRect();
  const wide = window.innerWidth >= 720;
  map.fitBounds(b, { padding: { top: 70, left: wide ? box.right + 50 : 50, right: 50, bottom: wide ? 50 : box.height + 40 }, maxZoom: pts.length === 1 ? 14 : 15, duration: 0 });
}

// ---------------------------------------------------------------- panel

function render() {
  if (state.ended || !state.room) return;
  announceSos();
  const eta = (m) => (m.row.arrived_at ? Infinity : (routes.get(m.row.user_id)?.durationS ?? 1e9));
  const list = [...state.members.values()].sort((a, b) =>
    eta(a) - eta(b) || a.row.display_name.localeCompare(b.row.display_name),
  );
  const roomDest = state.dests.find((d) => d.member_id == null);
  const arrived = list.filter((m) => m.row.arrived_at).length;
  const title = roomDest?.label || state.room.name;
  show(`${sosHtml()}${stopHtml(list)}<div class="head"><div><h1>${esc(title)}</h1>
    <p class="dim">${list.length ? (roomDest ? `${arrived} of ${list.length} arrived` : `${list.length} on the map`) : "Waiting for people to share"}</p></div>
    ${roomDest ? `<a class="chip" target="_blank" rel="noopener" href="${directions(roomDest)}">Directions</a>` : ""}</div>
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

const directions = (p) => `https://www.google.com/maps/dir/?api=1&destination=${Number(p.lat)},${Number(p.lng)}`;

/** Someone needs help: first thing on the page, whoever is looking. */
function sosHtml() {
  return sosNow()
    .filter(({ m }) => m.row.user_id !== state.me)
    .map(({ m, at }) => {
      const seen = m.pos ? `Location from ${ago(serverNow() - m.pos.at)}` : "No location yet";
      return `<div class="sos-card"><div><strong>SOS: ${esc(m.row.display_name)} needs help</strong>
        <span>Sent ${ago(serverNow() - at)}. ${seen.replace("from now", "is live")}. Call them.</span></div>
        ${m.pos ? `<a class="chip" target="_blank" rel="noopener" href="${directions(m.pos)}">Go to them</a>` : ""}</div>`;
    })
    .join("");
}

/** Everyone is meeting somewhere before the destination. */
function stopHtml(list) {
  const stop = stopOf(state.room);
  if (!stop) return "";
  const radius = (Number(state.room.settings?.arrival_radius_m) || 75) * 1.5;
  const going = list.filter((m) => !m.row.arrived_at);
  const there = going.filter((m) => m.pos && distanceM(m.pos, stop) <= radius).length;
  return `<div class="stop-card"><div><strong>Regroup at ${esc(stop.label)}</strong>
    <span>${there} of ${going.length} there. Everyone stops here first.</span></div>
    <a class="chip" target="_blank" rel="noopener" href="${directions(stop)}">Directions</a></div>`;
}

/** Says a new SOS once: spoken by screen readers, a buzz, and the tab's title. */
function announceSos() {
  const calls = sosNow().filter(({ m }) => m.row.user_id !== state.me);
  document.title = calls.length ? `SOS: ${calls[0].m.row.display_name}` : TITLE;
  for (const { m, at } of calls) {
    const key = `${m.row.user_id}:${at}`;
    if (state.sosSeen.has(key)) continue;
    state.sosSeen.add(key);
    say.textContent = `SOS. ${m.row.display_name} needs help.`;
    navigator.vibrate?.([300, 120, 300, 120, 600]);
    document.getElementById("panel").scrollTop = 0;
  }
}

const initial = (name) => ([...(name || "?").trim()][0] || "?").toUpperCase();

/** A blip isn't worth a word; ten seconds is. */
const offline = () => navigator.onLine === false || (downAt != null && Date.now() - downAt > 10_000);
window.addEventListener("offline", () => render());
window.addEventListener("online", () => render());

/** Your own part: what is being shared, and the way to change it. */
function footer() {
  if (state.role === "viewer") {
    return `<div class="foot"><p class="dim">${geo.problem ? "That didn't go through. Check your connection and try again." : "You're watching. Nobody sees where you are."}</p>
    <div class="row">${state.room.settings?.web_join === true ? `<button class="btn primary" type="button" data-do="join">Share location</button>` : ""}
    <button class="btn" type="button" data-do="leave">Leave</button></div></div>`;
  }
  const app = android ? ` <button class="link" type="button" data-do="app">Get the app</button> to keep going.` : "";
  if (geo.on && !geo.problem && offline()) {
    return `<div class="foot"><p class="dim">No connection. Others see where you last were. It carries on by itself.</p>
    <div class="row"><button class="btn" type="button" data-do="stop">Stop sharing</button><button class="btn" type="button" data-do="leave">Leave</button></div></div>`;
  }
  if (geo.moved) {
    return `<div class="foot"><p class="dim">Sharing moved to your other tab.</p>
    <div class="row"><button class="btn primary" type="button" data-do="share">Share from here</button><button class="btn" type="button" data-do="leave">Leave</button></div></div>`;
  }
  if (geo.refused && !geo.on && geo.problem) {
    return `<div class="foot"><p class="dim">${esc(geo.problem)}</p>
    <div class="row"><button class="btn primary" type="button" data-do="share">Try again</button><button class="btn" type="button" data-do="leave">Leave</button></div></div>`;
  }
  const [note, main] = geo.on
    ? [geo.problem ? esc(geo.problem) : `Stops when you lock your phone or leave this page.${app}`, `<button class="btn" type="button" data-do="stop">Stop sharing</button>`]
    : [geo.problem ? esc(geo.problem) : "You're not sharing. Others see where you last were.", `<button class="btn primary" type="button" data-do="share">Share location</button>`];
  const mine = goOf(state.me);
  const by = geo.on && !state.members.get(state.me)?.row.arrived_at
    ? `<div class="by" role="group" aria-label="How you're travelling">${Object.entries(TRAVEL)
        .map(([go, label]) => `<button type="button" data-go="${go}" aria-pressed="${go === mine}">${label}</button>`)
        .join("")}</div>`
    : "";
  return `<div class="foot">${by}<p class="dim">${note}</p><div class="row">${main}<button class="btn" type="button" data-do="leave">Leave</button></div></div>`;
}

view.addEventListener("click", (e) => {
  const btn = e.target.closest("button");
  if (!btn || !map) return;
  if (btn.dataset.go) return setGo(btn.dataset.go);
  const act = ACTIONS[btn.dataset.do];
  if (act) {
    btn.disabled = true; // one tap, one go; the redraw brings it back
    void act().finally(() => {
      btn.disabled = false;
    });
    return;
  }
  const m = state.members.get(btn.dataset.u);
  if (!m?.pos) return;
  touched = true;
  map.easeTo({ center: [m.pos.lng, m.pos.lat], zoom: Math.max(map.getZoom(), 14) });
});

// ---------------------------------------------------------------- your location

// The app's rules (src/services/location): vague and impossible fixes are
// dropped, and sending slows down with you.
const MAX_ACCURACY_M = 100;
const MAX_SPEED_MS = 70;
const geo = { on: null, watch: null, told: null, telling: false, asks: 0, last: null, sent: null, savedAt: 0, problem: null, jumps: 0, near: null, lock: null, moved: false, refused: false };

const geoLine = () => (geo.on && !geo.problem ? "Finding your location" : "Not sharing");

function onFix(p) {
  // A location asked for just before the page was hidden doesn't count either.
  if (!geo.on || state.ended || document.hidden) return;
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
  if (document.hidden) return;
  const speed = Number.isFinite(fix.s) ? fix.s : 0;
  const since = geo.sent ? fix.at - geo.sent.at : Infinity;
  if (since < (speed >= 7 ? 2_500 : speed >= 0.7 ? 4_000 : 20_000)) return;
  if (since < 30_000 && distanceM(geo.sent, fix) < Math.max(8, fix.a / 2)) return;
  geo.sent = fix;
  const tick = { v: 1, u: state.me, t: Math.round(fix.at + state.offsetMs), la: +fix.lat.toFixed(5), ln: +fix.lng.toFixed(5), a: Math.round(fix.a), st: speed >= 0.7 ? "mv" : "st" };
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
  // Too vague to tell from here: neither there nor away.
  if (geo.last.a > radius) return;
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
  geo.refused = true;
  void stopSharing().then(() =>
    problem(
      inApp
        ? `This app's browser can't share your location. ${OPEN_ELSEWHERE}`
        : "Location is blocked for this page. Allow it in your browser's settings for this site, then tap Try again.",
    ),
  );
}

const OPEN_ELSEWHERE = android ? "Open the link in Chrome." : "Open the link in Safari.";

function listen() {
  if (geo.watch != null) navigator.geolocation.clearWatch(geo.watch);
  geo.watch = navigator.geolocation.watchPosition(onFix, onGeoError, { enableHighAccuracy: true, maximumAge: 2_000, timeout: 20_000 });
}

function watchGeo() {
  listen();
  // The page only shares while it's awake, so it asks the screen to stay on.
  releaseLock();
  const ask = geo.asks;
  void navigator.wakeLock?.request("screen").then(
    (lock) => {
      if (geo.on && ask === geo.asks) geo.lock = lock;
      else void lock.release();
    },
    () => {},
  );
}

function releaseLock() {
  geo.asks++;
  void geo.lock?.release().catch(() => {});
  geo.lock = null;
}

async function startSharing() {
  if (!navigator.geolocation) return problem("This browser can't share a location. Open the link in Chrome or Safari.");
  geo.on = true;
  geo.moved = false;
  geo.problem = null;
  geo.sent = null;
  geo.savedAt = 0;
  rememberOff(false);
  store.setItem(TAB_KEY, JSON.stringify({ code, tab: TAB }));
  if (!document.hidden) watchGeo();
  await setSharing(true);
}

/** Turns the location off here, without telling the server anything. */
function stopGeo() {
  geo.on = false;
  geo.problem = null;
  geo.last = null;
  geo.near = null;
  if (geo.watch != null) navigator.geolocation.clearWatch(geo.watch);
  geo.watch = null;
  releaseLock();
}

/** Another tab of this browser started, or you stopped there: this one stops too. */
function followOtherTab() {
  if ((!geo.on && !geo.moved) || state.ended) return;
  let owner = null;
  try {
    owner = JSON.parse(store.getItem(TAB_KEY));
  } catch {
    // Not ours to read: carry on.
  }
  const moved = owner?.code === code && owner.tab !== TAB;
  if (geo.on && !moved && !readSaved()?.off) return;
  stopGeo();
  geo.moved = moved;
  if (moved && live) void channel.untrack();
  else track();
  render();
}
window.addEventListener("storage", followOtherTab);
// Closed: the other tab shouldn't go on saying that this one shares.
window.addEventListener("pagehide", () => {
  try {
    if (JSON.parse(store.getItem(TAB_KEY))?.tab === TAB) store.removeItem(TAB_KEY);
  } catch {
    // Nothing of ours there.
  }
});

/** A fix from before the connection dropped is only sent if it's still about now. */
function sendNewest() {
  if (!geo.on || state.ended) return;
  if (geo.last && Date.now() - geo.last.at < 30_000) {
    geo.sent = null;
    sendFix(geo.last);
  } else if (!document.hidden) {
    navigator.geolocation.getCurrentPosition(onFix, () => {}, { enableHighAccuracy: true, maximumAge: 0, timeout: 15_000 });
  }
}

async function stopSharing() {
  stopGeo();
  if (!state.ended) await setSharing(false);
}

async function setSharing(on) {
  const me = state.members.get(state.me);
  if (me) me.row = { ...me.row, sharing: on };
  render();
  track();
  await tellSharing();
}

/**
 * The server's own switch follows this one: one call at a time, so they can't
 * land in the wrong order, and again after a lost connection (snapshot).
 */
async function tellSharing() {
  if (geo.telling || state.role !== "traveler") return;
  geo.telling = true;
  try {
    while (!state.ended && geo.on != null && !geo.moved && geo.told !== geo.on) {
      const on = geo.on;
      const { data, error } = await supabase.rpc("set_sharing", { p_room_id: state.room.id, p_sharing: on });
      if (error || !data?.ok) break;
      geo.told = on;
    }
  } finally {
    geo.telling = false;
  }
}

/** Car, two-wheeler or on foot: changes your minutes for everyone. */
function setGo(go) {
  if (!TRAVEL[go]) return;
  state.goes.set(state.me, go);
  const v = readSaved();
  if (v) store.setItem(SAVED_KEY, JSON.stringify({ ...v, go }));
  track();
  render();
  void refreshRoutes();
}

/** Tells the others you're here, and whether the page is on screen. */
function track() {
  if (!live || state.role !== "traveler" || geo.moved) return;
  const me = state.members.get(state.me);
  void channel.track({ v: 1, name: me?.row.display_name ?? "", role: "traveler", sharing: geo.on, appState: document.hidden ? "bg" : "fg", dev: "web", go: goOf(state.me) });
}

document.addEventListener("visibilitychange", () => {
  if (state.ended || !state.room) return;
  track();
  if (document.hidden) {
    // The page says it stops when you leave it. Most phones do that by
    // themselves; this makes it true on all of them.
    if (geo.watch != null) navigator.geolocation.clearWatch(geo.watch);
    geo.watch = null;
    return;
  }
  followOtherTab();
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
  if (v) store.setItem(SAVED_KEY, JSON.stringify({ ...v, off }));
}

const ACTIONS = {
  share: () => {
    // iPhones remember a no until the page is loaded again.
    if (!geo.refused || store !== kept) return startSharing();
    rememberOff(false);
    location.reload();
    return new Promise(() => {});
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
  leave: () => leave("left"),
  // Off the map here first, so installing doesn't put you on it twice.
  app: async () => {
    if (await leave("app")) location.href = apkUrl;
  },
};

/** Your location stops at once. "You've left" only when the server knows. */
async function leave(why) {
  state.leaving = why;
  geo.problem = null;
  if (state.role === "traveler") {
    rememberOff(true);
    stopGeo();
    const me = state.members.get(state.me);
    if (me) me.row = { ...me.row, sharing: false };
    track();
  }
  const { data, error } = await supabase.rpc("leave_room", { p_room_id: state.room.id });
  if (state.ended) return true;
  if (error || !(data?.ok || data?.error === "not_member")) {
    state.leaving = null;
    problem("That didn't go through, so you're still on the trip, but not sharing. Check your connection and tap Leave again.");
    return false;
  }
  end(why);
  return true;
}

// ---------------------------------------------------------------- session

let supabase = null;
let channel = null;
let live = false; // the channel is up
let downAt = null; // since when it isn't
let timer = null;

const clock = (ms) => new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

/**
 * The trip is over. "Share until I get home" says so only when the server
 * marked them home: ending it by hand is not the same thing. The mark can
 * land just after the end, so give it a moment.
 */
function tripEnded(room) {
  if (state.ended || state.closing) return;
  if (room.settings?.stop_on_arrival !== true) return end("ended");
  state.closing = true;
  const host = () => state.members.get(room.host_id)?.row;
  const finish = () => {
    const at = host()?.arrived_at ? Date.parse(host().arrived_at) : NaN;
    if (Number.isFinite(at)) state.home = { name: host().display_name, at };
    end(state.home ? "home" : "ended");
  };
  if (host()?.arrived_at) finish();
  else setTimeout(finish, 1_500);
}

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
  forget();
  if (why === "kicked") fail("kicked");
  else if (why === "home") message(`${state.home.name} got home at ${clock(state.home.at)}`, "Sharing stopped by itself.");
  else if (why === "left") message("You've left the trip", "You're off everyone's map.");
  else if (why === "app") message("Getting Buds", "You're off the map here. Once it's installed, open your invite link again.");
  else if (why === "off") message("Watching was turned off", "The host stopped sharing this trip with browsers.");
  else if (why === "dropped") message("You're off this trip", "The host removed you or turned off joining from a browser, or you left in another tab.");
  else message("This trip has ended", state.role === "viewer" ? "Thanks for keeping an eye on everyone." : "Nobody sees your location any more.");
}

const newClient = () =>
  createClient(supabaseUrl, publishableKey, {
    auth: { storage: store, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  });

/** Nothing of this trip stays in the browser, nor who you were, unless another trip still needs that. */
function forget() {
  store.removeItem(SAVED_KEY);
  store.removeItem(TAB_KEY);
  for (let i = 0; i < store.length; i++) if (store.key(i)?.startsWith(SAVED)) return;
  supabase ??= newClient();
  void supabase.auth.signOut().catch(() => {});
}

async function snapshot() {
  const { data, error } = await supabase.rpc("get_room_snapshot", { p_room_id: state.room.id });
  if (data?.error === "not_member" && state.role === "traveler") return end(state.leaving ?? "dropped"), false;
  if (error || !data || data.ok === false) {
    // Not a member any more: dropped, removed, or the room is gone.
    if (data && data.ok === false) data.error === "kicked" ? end("kicked") : tripEnded(state.room);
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
  const mine = rows.find((r) => r.user_id === state.me);
  if (mine) geo.told = mine.sharing;
  void tellSharing();
  return true;
}

async function connect() {
  await supabase.realtime.setAuth();
  const old = channel;
  channel = null; // so its goodbye isn't taken for a lost connection
  live = false;
  if (old) await supabase.removeChannel(old);
  const mine = supabase.channel(`room:${state.room.id}`, {
    config: { private: true, broadcast: { self: false, ack: false }, presence: { key: state.me } },
  });
  channel = mine;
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
    drawMap();
    render();
    void refreshRoutes();
  });
  channel.on("broadcast", { event: "dest_change" }, ({ payload }) => {
    applyDest(payload?.operation, payload?.record, payload?.old_record);
    drawMap();
    render();
    void refreshRoutes();
  });
  channel.on("presence", { event: "sync" }, () => {
    let changed = false;
    for (const [uid, metas] of Object.entries(channel.presenceState())) {
      const go = metas[metas.length - 1]?.go;
      if (uid === state.me || !TRAVEL[go] || state.goes.get(uid) === go) continue;
      state.goes.set(uid, go);
      changed = true;
    }
    if (changed) void refreshRoutes();
  });
  channel.subscribe(async (status) => {
    if (state.ended || channel !== mine) return;
    live = status === "SUBSCRIBED";
    downAt = live ? null : (downAt ?? Date.now());
    track();
    if (live) sendNewest();
    // Refused, not just dropped: it may be that we were removed meanwhile.
    else if (status === "CHANNEL_ERROR") void snapshot();
    // Closed by the server: the client doesn't try again by itself.
    else if (status === "CLOSED") reconnect(mine);
    // After a drop, catch up from the server (and learn if we were removed).
    if (status === "SUBSCRIBED" && (await snapshot())) {
      drawMap();
      render();
    }
  });
}

function reconnect(was) {
  setTimeout(async () => {
    if (state.ended || channel !== was) return;
    if (await snapshot()) await connect();
    else reconnect(was);
  }, 3_000);
}

function readSaved() {
  try {
    return JSON.parse(store.getItem(SAVED_KEY));
  } catch {
    return null;
  }
}

/** Joins as a traveler or a viewer. False when the server says no. */
async function enter(name, role) {
  const { data, error } = await supabase.rpc("join_room", { p_code: code, p_display_name: name, p_role: role === "traveler" ? "web_traveler" : "viewer" });
  if (error || !data) return fail("network"), false;
  if (!data.ok) {
    if (data.error !== "network") store.removeItem(SAVED_KEY);
    return fail(data.error), false;
  }
  state.room = data.room;
  state.me = data.member.user_id;
  state.role = data.member.role === "viewer" ? "viewer" : "traveler";
  const go = TRAVEL[saved?.go] ? saved.go : "car";
  state.goes.set(state.me, go);
  store.setItem(SAVED_KEY, JSON.stringify({ code, name, role: state.role, off: saved?.off === true, go }));
  return true;
}

async function start(name, role) {
  show(`<p class="dim">Joining…</p>`);
  supabase = newClient();
  const { data: sess } = await supabase.auth.getSession();
  if (!sess.session) {
    const { error } = await supabase.auth.signInAnonymously();
    if (error) return error.status === 429 ? message("Too many people joining at once", "Try again in a minute.") : fail("auth");
  }
  if (!(await enter(name, role))) return;

  initMap();
  if (!(await snapshot())) return state.ended ? undefined : fail("network");
  render();
  await connect();
  if (role === "traveler" && !saved?.off) await startSharing();
  else if (role === "traveler") {
    geo.on = false;
    void tellSharing();
  }
  void refreshRoutes();
  // Ages, ETAs and expiring statuses move on their own; re-check the room
  // now and then in case a drop notice was missed.
  let n = 0;
  timer = setInterval(async () => {
    if (state.ended || document.hidden) return;
    if (++n % 12 === 0) await snapshot();
    // Quiet: a phone lying still may report nothing, and Safari's engine can
    // stop reporting for good after a reload. Starting over answers both.
    if (geo.on && geo.last && Date.now() - geo.last.at > 10_000) listen();
    checkArrival();
    drawMap();
    render();
    if (n % 3 === 0) void refreshRoutes();
  }, 5_000);
}

/** Before the name, not after a failed try: the way out of another app's browser. */
function elsewhere() {
  const url = `${location.host}/trip/${code}`;
  const chrome = `intent://${url}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(`https://${url}`)};end`;
  return `<div class="tip"><p>You opened this inside another app. Its browser may not be able to share your location.</p>
    ${android ? `<a class="btn" href="${esc(chrome)}">Open in Chrome</a>` : "<p>Open its menu and choose Safari.</p>"}</div>`;
}

function askName(preview) {
  const whose = preview?.host ? `${preview.host}'s trip` : "this trip";
  show(`<h1>${esc(share ? `Join ${whose}` : `Watch ${whose}`)}</h1>
  <p class="dim">${preview?.dest ? `To ${esc(preview.dest)}. ` : ""}${
    share
      ? "Everyone on the trip sees your name and where you are while this page is open."
      : "See everyone live on a map. The host sees your name, nobody sees where you are."
  }</p>
  ${share && inApp ? elsewhere() : ""}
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
    if (body?.error === "not_found") forget();
    else if (!preview) return fail("network");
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
