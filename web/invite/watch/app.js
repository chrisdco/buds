// Web viewer (docs/next-features.md §3): watch a Buds room in a browser.
//
// Signs in anonymously (the session lives in this tab only), joins with
// join_room(code, name, 'viewer'), then does what the app does: a snapshot
// for the start and the private room channel for live ticks and changes.
// Viewers can't send on the channel (server policy), never show on the
// map, and are dropped when the trip ends or the host turns watching off.
// Nothing is kept: no trail, only where people are now.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.108.1";

const { code, supabaseUrl, publishableKey } = window.BUDS;
const view = document.getElementById("view");
const NAME_KEY = "buds-watch-name";

const PALETTE = ["#F94144", "#F3722C", "#F8961E", "#F9C74F", "#90BE6D", "#43AA8B", "#577590", "#9B5DE5", "#F15BB5", "#00BBF9"];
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

function show(html) {
  view.innerHTML = html;
}

function message(title, body) {
  show(`<h1>${esc(title)}</h1>${body ? `<p class="dim">${esc(body)}</p>` : ""}
  <a class="btn ghost" href="/join/${esc(code)}">About this trip</a>`);
}

const ERRORS = {
  web_view_off: ["Watching isn't on", "The host hasn't turned on watching in a browser for this trip. Ask them to, then open the link again."],
  bad_code: ["This trip has ended", "Or the link is wrong. Ask for a new one."],
  room_ended: ["This trip has ended", null],
  room_locked: ["This trip is locked", "The host has closed it to new people."],
  room_full: ["Too many people watching", "Up to 10 can watch at once. Try again later."],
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
  members: new Map(), // userId -> { row, pos }
  dests: [],
  offsetMs: 0, // server - local
  ended: false,
};

const serverNow = () => Date.now() + state.offsetMs;

function applyMember(row) {
  if (!row) return;
  if (row.user_id === state.me) {
    if (row.left_at || row.kicked) end(row.kicked ? "kicked" : "dropped");
    return;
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
  const webView = room.settings && room.settings.web_view === true;
  if (room.status !== "active" || !webView) end(room.status !== "active" ? "ended" : "off");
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

// What the row says under a name. ETA v1: straight line at the last speed.
function line(m) {
  if (m.row.arrived_at) return "Arrived";
  if (!m.pos) return "No location yet";
  const age = serverNow() - m.pos.at;
  const parts = [];
  const dest = destFor(m);
  if (dest) {
    const d = distanceM(m.pos, dest);
    parts.push(`${km(d)} to go`);
    if (m.pos.speed && m.pos.speed > 1.5 && age < 2 * 60_000) {
      parts.push(`about ${Math.max(1, Math.round(d / m.pos.speed / 60))} min`);
    }
  }
  if (age > 2 * 60_000) parts.push(`seen ${ago(age)}`);
  return parts.join(" · ") || "Sharing";
}

// ---------------------------------------------------------------- map

let map = null;
const markers = new Map(); // userId -> maplibregl.Marker
const destMarkers = new Map();
let fitted = false;

function initMap() {
  const dark = !window.matchMedia || window.matchMedia("(prefers-color-scheme: dark)").matches;
  map = new window.maplibregl.Map({
    container: "map",
    style: `/watch/style-${dark ? "dark" : "light"}.json`,
    center: [78.9, 20.6],
    zoom: 3,
    attributionControl: { compact: true },
  });
}

function faceEl(userId, name) {
  const el = document.createElement("div");
  el.className = "face";
  el.style.background = colorFor(userId);
  el.textContent = (name || "?").trim().charAt(0).toUpperCase();
  el.title = name;
  return el;
}

function drawMap() {
  if (!map) return;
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
    mk.getElement().classList.toggle("stale", serverNow() - m.pos.at > 2 * 60_000);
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
  const panel = document.getElementById("panel").offsetHeight;
  map.fitBounds(b, { padding: { top: 60, left: 50, right: 50, bottom: panel + 30 }, maxZoom: 15, duration: 0 });
}

// ---------------------------------------------------------------- panel

function render() {
  if (state.ended || !state.room) return;
  const list = [...state.members.values()].sort((a, b) =>
    (a.row.arrived_at ? 1 : 0) - (b.row.arrived_at ? 1 : 0) || a.row.display_name.localeCompare(b.row.display_name),
  );
  const roomDest = state.dests.find((d) => d.member_id == null);
  show(`<h1>${esc(state.room.name)}</h1>
  <p class="dim">${roomDest ? `To ${esc(roomDest.label)} · ` : ""}Live · you're watching, not sharing</p>
  <ul class="members">${
    list.length
      ? list
          .map((m) => {
            const status = statusOf(m.row);
            return `<li><button type="button" data-u="${esc(m.row.user_id)}">
            <span class="dot" style="background:${colorFor(m.row.user_id)}"></span>
            <span class="who"><span class="name">${esc(m.row.display_name)}</span>
            <span class="dim">${esc(line(m))}</span>
            ${status ? `<span class="pill">${esc(status)}</span>` : ""}</span>
          </button></li>`;
          })
          .join("")
      : `<li class="dim">No one is sharing yet.</li>`
  }</ul>
  <button type="button" class="link" id="fit">Show everyone</button>`);
}

view.addEventListener("click", (e) => {
  const btn = e.target.closest("button");
  if (!btn || !map) return;
  if (btn.id === "fit") {
    const pts = [...state.members.values()].filter((m) => m.pos).map((m) => [m.pos.lng, m.pos.lat]);
    for (const d of state.dests) pts.push([d.lng, d.lat]);
    if (pts.length) fitTo(pts);
    return;
  }
  const m = state.members.get(btn.dataset.u);
  if (m?.pos) map.easeTo({ center: [m.pos.lng, m.pos.lat], zoom: Math.max(map.getZoom(), 14) });
});

// ---------------------------------------------------------------- session

let supabase = null;
let channel = null;
let timer = null;

function end(why) {
  if (state.ended) return;
  state.ended = true;
  clearInterval(timer);
  if (channel) supabase.removeChannel(channel);
  for (const mk of markers.values()) mk.remove();
  markers.clear();
  // Drop the anonymous session: nothing stays in this browser.
  void supabase?.auth.signOut().catch(() => {});
  if (why === "kicked") fail("kicked");
  else if (why === "off") message("Watching was turned off", "The host stopped sharing this trip with browsers.");
  else message("This trip has ended", "Thanks for keeping an eye on everyone.");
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
  state.members.clear();
  for (const row of data.members || []) applyMember(row);
  state.dests = data.destinations || [];
  return true;
}

async function connect() {
  await supabase.realtime.setAuth();
  channel = supabase.channel(`room:${state.room.id}`, {
    config: { private: true, broadcast: { self: false, ack: false } },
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
  });
  channel.subscribe(async (status) => {
    if (state.ended) return;
    // After a drop, catch up from the server (and learn if we were removed).
    if (status === "SUBSCRIBED" && (await snapshot())) {
      drawMap();
      render();
    }
  });
}

async function start(name) {
  show(`<p class="dim">Joining…</p>`);
  supabase = createClient(supabaseUrl, publishableKey, {
    auth: { storage: window.sessionStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  });
  const { data: sess } = await supabase.auth.getSession();
  if (!sess.session) {
    const { error } = await supabase.auth.signInAnonymously();
    if (error) return fail("auth");
  }
  const { data, error } = await supabase.rpc("join_room", { p_code: code, p_display_name: name, p_role: "viewer" });
  if (error || !data) return fail("network");
  if (!data.ok) return fail(data.error);
  state.room = data.room;
  state.me = data.member.user_id;
  sessionStorage.setItem(NAME_KEY, name);

  initMap();
  if (!(await snapshot())) return;
  render();
  map.on("load", drawMap);
  await connect();
  // Ages, ETAs and expiring statuses move on their own; re-check the room
  // now and then in case a drop notice was missed.
  let n = 0;
  timer = setInterval(async () => {
    if (state.ended) return;
    if (++n % 6 === 0) await snapshot();
    drawMap();
    render();
  }, 10_000);
}

function askName(preview) {
  const title = preview?.host ? `Watch ${preview.host}'s trip` : "Watch this trip";
  show(`<h1>${esc(title)}</h1>
  <p class="dim">${preview?.dest ? `To ${esc(preview.dest)}. ` : ""}See everyone live on a map. You watch; you don't share your location. The host sees your name.</p>
  <form id="name-form">
    <label for="name">Your name</label>
    <input id="name" name="name" maxlength="24" autocomplete="given-name" required value="${esc(sessionStorage.getItem(NAME_KEY) || "")}">
    <button class="btn primary" type="submit">Start watching</button>
  </form>`);
  document.getElementById("name-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const name = document.getElementById("name").value.trim().slice(0, 24);
    if (name) void start(name);
  });
}

async function main() {
  if (!code) return message("Check the link", "This watch link is incomplete.");
  if (!publishableKey) return message("Not set up yet", "Watching in a browser isn't available right now.");
  let preview = null;
  try {
    const r = await fetch(`${supabaseUrl}/functions/v1/invite-preview?code=${code}`);
    const body = await r.json();
    preview = body?.ok ? body.room : null;
  } catch {
    // Offline or blocked: join_room below gives the real answer.
  }
  if (preview && !preview.webView) return fail("web_view_off");
  if (!preview) return fail("bad_code");
  // Same tab, already joined: go straight back in.
  const saved = sessionStorage.getItem(NAME_KEY);
  if (saved) return start(saved);
  askName(preview);
}

void main();
