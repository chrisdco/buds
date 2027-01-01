// The invite and trip pages in real browser engines, set up as phones: Chrome
// as on a Pixel, WebKit as on an iPhone. The pages come from the site's own
// code, the server is a local Supabase stack, and nothing may reach the live
// one. Run: npm run test:phones (docs/e2e.md)
//
// Real here: the engine, storage, tabs, sockets, permissions, layout.
// Not real: GPS, and the lock screen. "Hidden" is the page being told so.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { after, before, describe, test } from "node:test";

import { createClient } from "@supabase/supabase-js";
import { chromium, devices, webkit } from "playwright";
import { WebSocket } from "ws";

const API = process.env.SUPABASE_URL ?? "http://127.0.0.1:54331";
const KEY = process.env.SUPABASE_ANON_KEY;
if (!KEY) throw new Error("Set SUPABASE_ANON_KEY (npx supabase status -o env)");
const PHONE = process.env.PHONE ?? "android";
const ios = PHONE === "iphone";
const device = devices[ios ? "iPhone 15" : "Pixel 7"];
const LIVE = "https://dswnnnzejegixtzlfpwn.supabase.co";
const SITE = new URL("../invite/", import.meta.url);

const FORT = { lat: 19.0418, lng: 72.8186 };
const ROAD = { latitude: 19.06, longitude: 72.83, accuracy: 10 };
const north = (m) => ({ ...ROAD, latitude: ROAD.latitude + m / 111_320 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(what, check, ms = 5_000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await check();
    if (v) return v;
    if (Date.now() > end) throw new Error(`Not within ${ms / 1000} s: ${what}`);
    await wait(50);
  }
}

// ---------------------------------------------------------------- the site

const previews = new Map(); // code -> what the invite-preview function says
const preview = (code) => (previews.has(code) ? { ok: true, room: previews.get(code) } : { ok: false, error: "not_found" });
const realFetch = globalThis.fetch;
globalThis.fetch = (to, init) => {
  if (!String(to).startsWith(LIVE)) return realFetch(to, init);
  const code = new URL(to).searchParams.get("code");
  return Promise.resolve(Response.json(preview(code)));
};
process.env.BUDS_SUPABASE_PUBLISHABLE_KEY = KEY;
const require = createRequire(import.meta.url);
const join = require("../invite/api/join.js");
const watch = require("../invite/api/watch.js");
const TYPES = { js: "text/javascript", css: "text/css", json: "application/json", png: "image/png", woff2: "font/woff2" };

const server = createServer(async (req, res) => {
  const { pathname } = new URL(req.url, "http://localhost");
  const [, kind, code] = pathname.match(/^\/(join|trip|watch)\/([A-Z0-9]{6})$/) ?? [];
  if (kind) {
    res.status = (n) => ((res.statusCode = n), res);
    res.send = (html) => res.end(html.replaceAll(LIVE, API));
    req.query = { code, share: kind === "trip" ? "1" : undefined };
    return (kind === "join" ? join : watch)(req, res);
  }
  try {
    const body = await readFile(new URL(`.${pathname}`, SITE));
    res.setHeader("Content-Type", TYPES[pathname.split(".").pop()] ?? "application/octet-stream");
    res.end(body);
  } catch {
    res.statusCode = 404;
    res.end();
  }
});

// ---------------------------------------------------------------- the people

const asha = createClient(API, KEY, { auth: { persistSession: false }, realtime: { transport: WebSocket } });
let engine;
let site;
const toLive = [];

async function ok(call) {
  const { data, error } = await call;
  assert.ifError(error);
  assert.equal(data.ok, true, JSON.stringify(data));
  return data;
}

async function trip() {
  const { room } = await ok(asha.rpc("create_room", { p_name: "Fort", p_display_name: "Asha", p_mode: "converge" }));
  await ok(asha.rpc("set_destination", { p_room_id: room.id, p_lat: FORT.lat, p_lng: FORT.lng, p_label: "Bandra Fort" }));
  previews.set(room.code, { name: "Fort", mode: "converge", host: "Asha", dest: "Bandra Fort", buds: 1, webJoin: true, webView: false });
  const seen = { ...room, ticks: [], presence: {} };
  const channel = asha.channel(`room:${room.id}`, { config: { private: true, presence: { key: "asha" } } });
  channel.on("broadcast", { event: "loc" }, ({ payload }) => seen.ticks.push(payload));
  channel.on("presence", { event: "sync" }, () => (seen.presence = channel.presenceState()));
  await new Promise((done, fail) => channel.subscribe((s, e) => (s === "SUBSCRIBED" ? done() : s === "CHANNEL_ERROR" && fail(e))));
  seen.member = async (name) => {
    const { data } = await asha.rpc("get_room_snapshot", { p_room_id: room.id });
    return data.members.find((m) => m.display_name === name);
  };
  return seen;
}

/** One phone. Its tabs share storage and a location. */
async function phone({ allowed = true } = {}) {
  const context = await engine.newContext({
    ...device,
    baseURL: site,
    geolocation: ROAD,
    permissions: allowed ? ["geolocation"] : [],
  });
  context.setDefaultTimeout(15_000);
  await context.route(/supabase\.co/, (route) => (toLive.push(route.request().url()), route.abort()));
  await context.route(/\/functions\/v1\/invite-preview/, (route) => route.fulfill({ json: preview(new URL(route.request().url()).searchParams.get("code")) }));
  await context.route(/\/functions\/v1\/route/, (route) => route.fulfill({ status: 503, json: { error: "no route" } }));
  const errors = [];
  context.on("weberror", (e) => errors.push(e.error().message));
  return { context, errors };
}

const says = (page, text, timeout = 15_000) => page.locator("#view").getByText(text).first().waitFor({ timeout });
const tap = (page, name) => page.getByRole("button", { name, exact: true }).tap();

/** From the invite link to sharing, the way a friend does it. */
async function joinAs(page, code, name) {
  await page.goto(`/join/${code}`);
  await page.getByRole("link", { name: "Join in browser" }).filter({ visible: true }).tap();
  await page.getByLabel("Your name").fill(name);
  await tap(page, "Join and share my location");
  await says(page, `${name} (you)`);
}

async function sam(room) {
  const it = await phone();
  const page = await it.context.newPage();
  await joinAs(page, room.code, "Sam");
  await until("Asha sees Sam", () => room.ticks.length);
  return { ...it, page, id: (await room.member("Sam")).user_id };
}

/** Driving for a while: how many locations Asha got. */
async function drive(room, context, from, seconds = 6) {
  const before = room.ticks.length;
  for (let i = 1; i <= seconds; i++) {
    await context.setGeolocation(north(from + i * 30));
    await wait(1_000);
  }
  return room.ticks.length - before;
}

const setHidden = (page, hidden) =>
  page.evaluate((h) => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => h });
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (h ? "hidden" : "visible") });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);

/** Kept as a picture in the job's own log, where there's no download. */
async function picture(page, name) {
  if (!process.env.PICTURES) return;
  const jpg = await page.screenshot({ type: "jpeg", quality: 45, scale: "css" });
  console.log(`PICTURE ${PHONE}-${name} ${jpg.toString("base64")}`);
}

before(async () => {
  await new Promise((done) => server.listen(0, done));
  site = `http://localhost:${server.address().port}`;
  engine = await (ios ? webkit : chromium).launch({ args: ios ? [] : ["--enable-unsafe-swiftshader"] });
  const { error } = await asha.auth.signInAnonymously();
  assert.ifError(error);
  await wait(1_000); // the local servers' clocks can be a moment apart
  await asha.realtime.setAuth();
});

after(async () => {
  await engine?.close();
  await asha.removeAllChannels();
  server.close();
  assert.deepEqual(toLive, [], "the live server was asked for something");
  setTimeout(() => process.exit(), 200);
});

describe(`a guest on ${ios ? "an iPhone" : "Android"}`, { concurrency: 3 }, () => {
  test("from the invite link to everyone's map within 5 seconds", async () => {
    const room = await trip();
    const { context, errors } = await phone();
    const page = await context.newPage();
    await page.goto(`/join/${room.code}`);
    await picture(page, "1-invite");
    await page.getByRole("link", { name: "Join in browser" }).filter({ visible: true }).tap();
    await page.getByLabel("Your name").fill("Sam");
    await picture(page, "2-name");
    const from = Date.now();
    await tap(page, "Join and share my location");
    await until("a location", () => room.ticks[0]);
    assert.ok(Date.now() - from < 5_000);
    await says(page, "Sam (you)");
    await page.locator("#map canvas").waitFor();
    // You and the place, both on the map and not under the sheet.
    await until("Sam's face on the map", async () => (await page.locator(".face").count()) === 1);
    await wait(500);
    const sheet = await page.locator("#panel").boundingBox();
    for (const mark of [".face", ".dest"]) {
      const at = await page.locator(mark).boundingBox();
      assert.ok(at.x >= 0 && at.y >= 0 && at.x + at.width <= sheet.width && at.y + at.height <= sheet.y, `${mark} is out of sight: ${JSON.stringify({ at, sheet })}`);
    }
    await wait(2_500);
    await picture(page, "3-sharing");
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(wide <= 0, `the page is ${wide} px too wide`);
    assert.deepEqual(errors, []);
  });

  test("two guests see each other, and where they are", async () => {
    const room = await trip();
    const { page } = await sam(room);
    const ravi = await (await phone()).context.newPage();
    await joinAs(ravi, room.code, "Ravi");
    for (const [p, other] of [[page, "Ravi"], [ravi, "Sam"]]) {
      await p.locator("li", { hasText: other }).getByText("Live").waitFor();
      await until("three on the map or named", async () => (await p.locator(".face").count()) >= 2);
    }
  });

  test("two tabs: Stop in one stops both", async () => {
    const room = await trip();
    const { context, page } = await sam(room);
    const second = await context.newPage();
    await second.goto(`/trip/${room.code}`);
    await says(second, "Sam (you)");
    await says(page, "Sharing moved to your other tab");
    await until("the second tab drives", async () => (await drive(room, context, 0, 3)) > 0, 15_000);
    await tap(second, "Stop sharing");
    await says(second, "You're not sharing");
    await wait(500);
    assert.equal(await drive(room, context, 200), 0);
    assert.equal((await room.member("Sam")).sharing, false);
    await picture(page, "4-other-tab");
  });

  test("reloading: the same Sam, still sharing; after Stop, still stopped", async () => {
    const room = await trip();
    const { context, page, id } = await sam(room);
    await page.reload();
    await says(page, "Sam (you)");
    await until("sharing again", async () => (await drive(room, context, 0, 2)) > 0, 25_000);
    assert.equal((await room.member("Sam")).user_id, id);
    await tap(page, "Stop sharing");
    await page.reload();
    await says(page, "You're not sharing");
    assert.equal(await drive(room, context, 200, 4), 0);
  });

  test("leaving without a signal, and again with one", async () => {
    const room = await trip();
    const { context, page } = await sam(room);
    await context.setOffline(true);
    await says(page, "No connection");
    await picture(page, "5-offline");
    await tap(page, "Leave");
    await says(page, "still on the trip, but not sharing", 30_000);
    await page.locator("li", { hasText: "Sam (you)" }).getByText("Sharing paused").waitFor();
    await picture(page, "6-leave-failed");
    await context.setOffline(false);
    await wait(500);
    assert.equal(await drive(room, context, 0, 4), 0);
    await tap(page, "Leave");
    await says(page, "You've left the trip");
    assert.equal(await room.member("Sam"), undefined);
    await until("nothing kept in the browser", () => page.evaluate(() => !Object.keys(localStorage).some((k) => /^(buds|sb-)/.test(k))));
  });

  test("the signal goes and comes back: sharing carries on", async () => {
    const room = await trip();
    const { context, page } = await sam(room);
    await context.setOffline(true);
    await says(page, "No connection");
    await wait(2_000);
    await context.setOffline(false);
    await until("Sam moves again", async () => (await drive(room, context, 0, 2)) > 0, 40_000);
    await page.getByText("No connection").waitFor({ state: "hidden" });
  });

  test("location refused, then allowed", async () => {
    const room = await trip();
    const { context } = await phone({ allowed: false });
    const page = await context.newPage();
    await joinAs(page, room.code, "Sam");
    await says(page, "Location is blocked for this page");
    await picture(page, "7-refused");
    await page.locator("li", { hasText: "Asha" }).waitFor();
    assert.equal(room.ticks.length, 0);
    await context.grantPermissions(["geolocation"]);
    await tap(page, "Try again");
    await until("Asha sees Sam", async () => (await drive(room, context, 0, 2)) > 0, 15_000);
  });

  test("the page hidden and brought back", async () => {
    const room = await trip();
    const { context, page, id } = await sam(room);
    await setHidden(page, true);
    await until("paused for Asha", () => room.presence[id]?.at(-1)?.appState === "bg");
    assert.equal(await drive(room, context, 0), 0);
    await setHidden(page, false);
    await until("back for Asha", async () => (await drive(room, context, 200, 2)) > 0 && room.presence[id]?.at(-1)?.appState === "fg", 15_000);
  });

  test("two trips in two tabs: leaving one leaves the other alone", async () => {
    const [one, two] = await Promise.all([trip(), trip()]);
    const { context } = await sam(one);
    const other = await context.newPage();
    await joinAs(other, two.code, "Sam");
    await until("sharing in the second", () => two.ticks.length);
    await tap(other, "Leave");
    await says(other, "You've left the trip");
    await until("still sharing in the first", async () => (await drive(one, context, 0, 3)) > 0, 20_000);
  });

  test("removed by the host: off the trip, location off", async () => {
    const room = await trip();
    const { context, page, id } = await sam(room);
    await ok(asha.rpc("kick_member", { p_room_id: room.id, p_user_id: id }));
    await says(page, "You were removed", 5_000);
    await picture(page, "8-removed");
    assert.equal(await drive(room, context, 0, 4), 0);
  });
});
