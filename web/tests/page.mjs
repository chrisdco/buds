// The browser trip page (web/invite/watch/app.js) running without a browser:
// jsdom for the page, a stand-in map and location, and the real Supabase
// client against a real local stack. So joining, the private channel and the
// server's rules are the real thing; how it looks and what a phone's browser
// allows are not tested here.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

import { createClient } from "supabase-js-page";
import { JSDOM } from "jsdom";
import { WebSocket } from "ws";

export const URL = process.env.SUPABASE_URL ?? "http://127.0.0.1:54331";
export const KEY = process.env.SUPABASE_ANON_KEY;
if (!KEY) throw new Error("Set SUPABASE_ANON_KEY (npx supabase status -o env)");

const APP = process.env.BUDS_APP_JS ?? new globalThis.URL("../invite/watch/app.js", import.meta.url);
const file = readFileSync(APP, "utf8");
const source = file.replace(/^import \{ createClient \} from .*$/m, "");
// The same Supabase client the page loads, not the app's.
const used = createRequire(import.meta.url)("supabase-js-page/package.json").version;
if (!file.includes(`/@supabase/supabase-js@${used}"`)) throw new Error(`app.js no longer loads supabase-js ${used}: change supabase-js-page in package.json with it`);
if (/^import /m.test(source)) throw new Error("app.js imports something these tests don't stand in for");

export const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Waits for something to be true, and says what it was waiting for. */
export async function until(what, check, ms = 5_000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await check();
    if (v) return v;
    if (Date.now() > end) throw new Error(`Not within ${ms / 1000} s: ${typeof what === "function" ? what() : what}`);
    await wait(50);
  }
}

/** One browser: what its tabs share. */
export function browser({ userAgent = "Mozilla/5.0 (Linux; Android 16) Chrome/150 Mobile", storage = true } = {}) {
  const kept = new Map();
  const tabs = new Set();
  const box = {
    offline: false,
    sockets: new Set(),
    kept,
    tabs,
    /** The connection goes, and comes back. */
    setOffline(on) {
      box.offline = on;
      if (on) for (const s of box.sockets) s.terminate();
      for (const t of tabs) t.window.dispatchEvent(new t.window.Event(on ? "offline" : "online"));
    },
    open: (code, opts) => openTab(box, code, opts),
  };
  box.storageFor = (tab) => {
    const changed = (key, newValue) => {
      for (const t of tabs) if (t !== tab) setTimeout(() => t.window.dispatchEvent(new t.window.StorageEvent("storage", { key, newValue })));
    };
    return {
      get length() {
        return kept.size;
      },
      key: (i) => [...kept.keys()][i] ?? null,
      getItem: (k) => kept.get(k) ?? null,
      setItem: (k, v) => {
        kept.set(k, String(v));
        changed(k, String(v));
      },
      removeItem: (k) => {
        if (kept.delete(k)) changed(k, null);
      },
    };
  };
  box.userAgent = userAgent;
  box.storage = storage;
  return box;
}

function openTab(box, code, { share = true, preview = {} } = {}) {
  const dom = new JSDOM(`<div id="map"></div><section id="panel"><div id="view"></div></section><p id="say"></p>`, {
    url: `https://buds.test/${share ? "trip" : "watch"}/${code}`,
    runScripts: "outside-only",
  });
  const { window } = dom;
  const tab = { window, watches: new Map(), sockets: new Set(), errors: [], hidden: false, fix: null };
  const define = (on, name, get) => Object.defineProperty(on, name, { configurable: true, get });

  // The location: tab.move() is the phone moving. Blocked behaves like a "no".
  let next = 1;
  const blocked = (err) => setTimeout(() => err({ code: 1 }));
  const geolocation = {
    watchPosition(ok, err) {
      const id = next++;
      if (tab.blocked) blocked(err);
      else {
        tab.watches.set(id, ok);
        if (tab.fix) setTimeout(() => tab.watches.get(id)?.(tab.fix));
      }
      return id;
    },
    clearWatch: (id) => void tab.watches.delete(id),
    getCurrentPosition: (ok, err) => (tab.blocked ? blocked(err) : tab.fix && setTimeout(() => ok(tab.fix))),
  };
  // A phone says where it is every second, also when it stands still.
  const beat = setInterval(() => {
    if (tab.fix && !tab.deaf) for (const ok of [...tab.watches.values()]) ok(tab.fix);
  }, 1_000);
  define(window.navigator, "geolocation", () => geolocation);
  define(window.navigator, "userAgent", () => box.userAgent);
  define(window.navigator, "onLine", () => !box.offline);
  define(window.document, "hidden", () => tab.hidden);
  const storage = box.storageFor(tab);
  define(window, "localStorage", () => {
    if (!box.storage) throw new Error("SecurityError");
    return storage;
  });

  const face = window.document.createElement("i");
  class Quiet {
    constructor() {
      return new Proxy(this, { get: (t, k) => (k === "getElement" ? () => face : k === "getZoom" ? () => 14 : k === "getSource" ? () => undefined : () => new Quiet()) });
    }
  }
  window.maplibregl = { Map: Quiet, Marker: Quiet, LngLatBounds: Quiet };

  const online = async (input, init) => {
    if (box.offline) throw new TypeError("Failed to fetch");
    const to = String(input?.url ?? input);
    if (tab.refuse && to.includes(tab.refuse)) throw new TypeError("Failed to fetch");
    // Edge functions aren't part of the local stack here.
    if (to.includes("/invite-preview")) return Response.json({ ok: true, room: { host: "Asha", dest: "Bandra Fort", webJoin: true, webView: true, ...preview } });
    if (to.includes("/functions/")) return Response.json({ error: "no route" }, { status: 503 });
    return fetch(input, init);
  };
  window.fetch = online;
  class Socket extends WebSocket {
    constructor(...args) {
      super(...args);
      if (box.offline || tab.closed) this.terminate();
      tab.sockets.add(this);
      box.sockets.add(this);
      this.on("close", () => box.sockets.delete(this));
    }
  }
  const createPageClient = (url, key, opts) => (tab.client = createClient(url, key, { ...opts, global: { fetch: online }, realtime: { transport: Socket } }));

  window.addEventListener("error", (e) => tab.errors.push(e.error ?? e.message));
  window.BUDS = { code, share, supabaseUrl: URL, publishableKey: KEY, apkUrl: "https://buds.test/get" };
  box.tabs.add(tab);
  window.createClient = createPageClient;
  // In a function: a module's names aren't the window's.
  window.eval(`(() => {${source}\n})()`);

  Object.assign(tab, {
    text: () => window.document.getElementById("view").textContent.replace(/\s+/g, " ").trim(),
    see: (what, ms) => until(() => `the page says “${what}” (it says “${tab.text()}”)`, () => tab.text().includes(what), ms),
    tap: async (label) => {
      const btn = await until(() => `a button “${label}” (page: “${tab.text()}”)`, () =>
        [...window.document.querySelectorAll("button")].find((b) => b.textContent.trim() === label && !b.disabled));
      btn.click();
    },
    join: async (name) => {
      await until("the name question", () => window.document.getElementById("name"));
      window.document.getElementById("name").value = name;
      window.document.querySelector("form button").click();
    },
    move: (lat, lng, accuracy = 10, speed = 10) => {
      tab.fix = { coords: { latitude: lat, longitude: lng, accuracy, heading: null, speed } };
      for (const ok of [...tab.watches.values()]) ok(tab.fix);
    },
    hide: (hidden) => {
      tab.hidden = hidden;
      window.document.dispatchEvent(new window.Event("visibilitychange"));
    },
    close: () => {
      window.dispatchEvent(new window.Event("pagehide"));
      box.tabs.delete(tab);
      clearInterval(beat);
      tab.watches.clear();
      tab.closed = true;
      for (const s of tab.sockets) s.terminate();
      window.close();
    },
  });
  return tab;
}
