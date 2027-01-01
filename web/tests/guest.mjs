// A browser guest from joining to leaving (docs/web-plan.md), against a local
// Supabase stack. Run: npm run test:web
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";

import { createClient } from "@supabase/supabase-js";
import { WebSocket } from "ws";

import { browser, KEY, until, URL, wait } from "./page.mjs";

const FORT = { lat: 19.0418, lng: 72.8186 };
const ROAD = { lat: 19.06, lng: 72.83 };
/** Metres north, near enough. */
const north = (p, m) => [p.lat + m / 111_320, p.lng];

// Asha has the app: she makes the trips and sees what the app would.
const asha = createClient(URL, KEY, { auth: { persistSession: false }, realtime: { transport: WebSocket } });
const open = [];

async function ok(call) {
  const { data, error } = await call;
  assert.ifError(error);
  assert.equal(data.ok, true, JSON.stringify(data));
  return data;
}

async function trip() {
  const { room } = await ok(asha.rpc("create_room", { p_name: "Fort", p_display_name: "Asha", p_mode: "converge" }));
  await ok(asha.rpc("set_destination", { p_room_id: room.id, p_lat: FORT.lat, p_lng: FORT.lng, p_label: "Bandra Fort" }));
  const seen = { ...room, ticks: [], presence: {} };
  const channel = asha.channel(`room:${room.id}`, { config: { private: true, presence: { key: "asha" } } });
  channel.on("broadcast", { event: "loc" }, ({ payload }) => seen.ticks.push({ ...payload, got: Date.now() }));
  channel.on("presence", { event: "sync" }, () => (seen.presence = channel.presenceState()));
  await new Promise((done, fail) => channel.subscribe((s, e) => (s === "SUBSCRIBED" ? done() : s === "CHANNEL_ERROR" && fail(e))));
  seen.member = async (name) => {
    const { data } = await asha.rpc("get_room_snapshot", { p_room_id: room.id });
    return data.members.find((m) => m.display_name === name);
  };
  seen.guest = (id) => seen.presence[id]?.at(-1);
  /** Nothing arrives, although the phone keeps moving. */
  seen.silent = async (tabs, ms = 6_000) => {
    await wait(500); // what was already on its way
    const n = seen.ticks.length;
    for (let i = 1; i <= ms / 500; i++) {
      for (const t of tabs) t.move(...north(ROAD, 2_000 + i * 40));
      await wait(500);
    }
    assert.equal(seen.ticks.length, n, "a location still went out");
  };
  return seen;
}

/** A browser with Sam in it, sharing. */
async function sam(room, opts) {
  const box = browser(opts);
  open.push(box);
  const tab = box.open(room.code);
  tab.move(ROAD.lat, ROAD.lng);
  await tab.join("Sam");
  await until("Asha sees Sam move", () => room.ticks.length);
  const { user_id: id } = await room.member("Sam");
  return { box, tab, id };
}

before(async () => {
  const { error } = await asha.auth.signInAnonymously();
  assert.ifError(error);
  await wait(1_000); // the local servers' clocks can be a moment apart
  await asha.realtime.setAuth();
});

after(async () => {
  for (const box of open) for (const tab of [...box.tabs]) tab.close();
  await asha.removeAllChannels();
  // The page keeps timers and a socket for as long as it's open.
  setTimeout(() => process.exit(), 200);
});

describe("a guest in the browser", { concurrency: true }, () => {
  test("joins and is on the app's map within 5 seconds", async () => {
    const room = await trip();
    const box = browser();
    open.push(box);
    const tab = box.open(room.code);
    tab.move(ROAD.lat, ROAD.lng, 10, 0); // standing still
    await tab.join("Sam");
    const from = Date.now();
    const tick = await until("a location", () => room.ticks[0]);
    assert.ok(tick.got - from < 5_000);
    assert.deepEqual([tick.la, tick.ln], [ROAD.lat, ROAD.lng]);
    const row = await room.member("Sam");
    assert.equal(row.via_web, true);
    assert.equal(tick.u, row.user_id);
    await tab.see("Sam (you)");
    assert.deepEqual(tab.errors, []);
  });

  test("stops when they tap Stop, and stays stopped after a reload", async () => {
    const room = await trip();
    const { box, tab, id } = await sam(room);
    await tab.tap("Stop sharing");
    await tab.see("You're not sharing");
    assert.equal(tab.watches.size, 0);
    await room.silent([tab]);
    tab.close();
    const again = box.open(room.code);
    await again.see("You're not sharing");
    assert.equal((await room.member("Sam")).user_id, id);
    await room.silent([again], 2_000);
  });

  test("two tabs: the newest shares, and Stop there stops both", async () => {
    const room = await trip();
    const { box, tab, id } = await sam(room);
    const second = box.open(room.code);
    second.move(...north(ROAD, 50));
    await tab.see("Sharing moved to your other tab");
    assert.equal(tab.watches.size, 0);
    await until("one tab of Sam online", () => room.presence[id]?.length === 1);
    await until("the second tab shares", () => second.watches.size === 1);

    await second.tap("Stop sharing");
    await second.see("You're not sharing");
    await room.silent([tab, second]);
    assert.equal((await room.member("Sam")).sharing, false);

    await tab.tap("Share from here");
    const n = room.ticks.length;
    tab.move(...north(ROAD, 3_000));
    await until("the first tab shares again", () => room.ticks.length > n);
  });

  test("stopped in one tab while the other was asleep: it doesn't start again", async () => {
    const room = await trip();
    const { box, tab } = await sam(room);
    tab.hide(true);
    // A browser that never told the first tab: only the saved note is there.
    const key = `buds-trip:${room.code}`;
    const saved = JSON.parse(box.kept.get(key));
    box.kept.set(key, JSON.stringify({ ...saved, off: true }));
    tab.hide(false);
    await tab.see("You're not sharing");
    await room.silent([tab], 3_000);
  });

  test("a locked phone is paused on the app's map, and carries on after", async () => {
    const room = await trip();
    const { tab, id } = await sam(room);
    tab.hide(true);
    await until("Sam is in the background", () => room.guest(id)?.appState === "bg");
    assert.equal(tab.watches.size, 0);
    await room.silent([tab], 4_000);
    const n = room.ticks.length;
    tab.hide(false);
    tab.move(...north(ROAD, 60));
    await until("Sam is back", () => room.guest(id)?.appState === "fg" && room.ticks.length > n);
  });

  for (const [how, act, says] of [
    ["the host removes them", (room, id) => asha.rpc("kick_member", { p_room_id: room.id, p_user_id: id }), "You were removed"],
    ["the host turns browser joining off", (room) => asha.rpc("set_mode", { p_room_id: room.id, p_mode: "converge", p_settings: { web_join: false } }), "You're off this trip"],
    ["the trip ends", (room) => asha.rpc("end_room", { p_room_id: room.id }), "This trip has ended"],
  ]) {
    test(`${how}: sharing stops within 5 seconds`, async () => {
      const room = await trip();
      const { box, tab, id } = await sam(room);
      await ok(act(room, id));
      await until("the location is off", () => tab.watches.size === 0);
      await tab.see(says);
      await until("nothing is kept in the browser", () => box.kept.size === 0);
      await room.silent([tab], 3_000);
    });
  }

  test("a vague location doesn't count as arriving, a good one does", async () => {
    const room = await trip();
    const { tab } = await sam(room);
    tab.move(...north(FORT, 30), 95, 0);
    for (let i = 0; i < 3; i++) tab.move(...north(FORT, 30), 95, 0); // past the jump filter
    await wait(16_500); // ten seconds inside, looked at every five
    assert.equal((await room.member("Sam")).arrived_at, null);
    tab.move(...north(FORT, 30), 12, 0);
    await until("Sam arrived", async () => (await room.member("Sam")).arrived_at, 18_000);
  });

  test("no connection: says so, then sends where they are now", async () => {
    const room = await trip();
    const { box, tab } = await sam(room);
    box.setOffline(true);
    await tab.see("No connection");
    const n = room.ticks.length;
    // Driving on at 50 m a second.
    for (const m of [50, 100]) {
      await wait(1_000);
      tab.move(...north(ROAD, m));
    }
    const here = north(ROAD, 100);
    await wait(500);
    assert.equal(room.ticks.length, n);
    box.setOffline(false);
    const tick = await until("the newest location", () => room.ticks[n], 25_000);
    assert.equal(tick.la, +here[0].toFixed(5));
    await until("the warning is gone", () => !tab.text().includes("No connection"), 8_000);
  });

  test("the browser stops reporting the location: the page starts it again", async () => {
    const room = await trip();
    const { tab } = await sam(room);
    tab.deaf = true;
    const first = [...tab.watches.keys()][0];
    await until("a new watch", () => tab.watches.size === 1 && !tab.watches.has(first), 20_000);
  });

  test("back online behind a locked screen: nothing is sent", async () => {
    const room = await trip();
    const { box, tab, id } = await sam(room);
    box.setOffline(true);
    await wait(1_200); // a new location, not sent
    tab.hide(true);
    const n = room.ticks.length;
    box.setOffline(false);
    await until("Sam is back, in the background", () => room.guest(id)?.appState === "bg", 25_000);
    await wait(1_500);
    assert.equal(room.ticks.length, n);
  });

  test("shares and stops without a connection: the server hears it later", async () => {
    const room = await trip();
    const { box, tab } = await sam(room);
    for (const [label, sharing] of [["Stop sharing", false], ["Share location", true]]) {
      box.setOffline(true);
      await tab.tap(label);
      await wait(300);
      assert.equal((await room.member("Sam")).sharing, !sharing);
      box.setOffline(false);
      await until(`the server says sharing: ${sharing}`, async () => (await room.member("Sam")).sharing === sharing, 25_000);
    }
  });

  test("leaving without a connection: not sharing, and no goodbye that isn't true", async () => {
    const room = await trip();
    const { box, tab } = await sam(room);
    box.setOffline(true);
    await tab.tap("Leave");
    await tab.see("still on the trip, but not sharing", 15_000);
    assert.equal(tab.watches.size, 0);
    assert.ok(await room.member("Sam"));
    box.setOffline(false);
    await tab.tap("Leave");
    await tab.see("You've left the trip");
    assert.equal(await room.member("Sam"), undefined);
  });

  test("the server closes the channel: it comes back by itself", async () => {
    const room = await trip();
    const { tab } = await sam(room);
    // What another tab's sign-out does: a token that isn't on the trip.
    await tab.client.realtime.setAuth(KEY);
    await until("the channel is closed", () => tab.client.getChannels().every((c) => c.state === "closed"));
    const n = room.ticks.length;
    let m = 0;
    const driving = setInterval(() => tab.move(...north(ROAD, (m += 40))), 1_000);
    await until("Sam moves again", () => room.ticks.length > n, 15_000).finally(() => clearInterval(driving));
  });

  test("two trips in two tabs: stopping or leaving one doesn't touch the other", async () => {
    const [one, two] = await Promise.all([trip(), trip()]);
    const { box, tab } = await sam(one);
    const other = box.open(two.code);
    other.move(ROAD.lat, ROAD.lng);
    await other.join("Sam");
    await until("sharing in both", () => two.ticks.length);
    await other.tap("Stop sharing");
    await other.see("You're not sharing");
    assert.equal(tab.watches.size, 1);
    await other.tap("Leave");
    await other.see("You've left the trip");
    const n = one.ticks.length;
    tab.move(...north(ROAD, 60));
    await until("still sharing in the first", () => one.ticks.length > n);
    assert.ok([...box.kept.keys()].some((k) => k.startsWith("sb-")), "signed out of the trip that goes on");
  });

  test("a trip that won't load says so", async () => {
    const room = await trip();
    const box = browser();
    open.push(box);
    const tab = box.open(room.code);
    tab.refuse = "get_room_snapshot";
    await tab.join("Sam");
    await tab.see("Couldn't open the trip", 15_000);
  });

  test("removed while they had no connection: says so when it's back", async () => {
    const room = await trip();
    const { box, tab, id } = await sam(room);
    box.setOffline(true);
    await wait(500);
    await ok(asha.rpc("kick_member", { p_room_id: room.id, p_user_id: id }));
    await wait(500);
    box.setOffline(false);
    await tab.see("You're off this trip", 30_000);
    assert.equal(tab.watches.size, 0);
  });

  test("a browser that keeps nothing can still join", async () => {
    const room = await trip();
    const { tab } = await sam(room, { storage: false });
    await tab.see("Sam (you)");
    assert.deepEqual(tab.errors, []);
  });

  test("inside another app: a way out before the name, and plain words after a no", async () => {
    const room = await trip();
    const box = browser({ userAgent: "Mozilla/5.0 (Linux; Android 16; wv) Chrome/150 Mobile Instagram 400" });
    open.push(box);
    const tab = box.open(room.code);
    tab.blocked = true;
    await tab.see("inside another app");
    const link = [...tab.window.document.querySelectorAll("a")].find((a) => a.textContent === "Open in Chrome");
    assert.match(link.href, new RegExp(`^intent://buds\\.test/trip/${room.code}#Intent;scheme=https;package=com\\.android\\.chrome;`));
    await tab.join("Sam");
    await tab.see("This app's browser can't share your location");
    // Still on the trip, seeing the others.
    await tab.see("Asha");
    assert.equal((await room.member("Sam")).sharing, false);
  });
});
