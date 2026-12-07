#!/usr/bin/env node
// Repeatable speed numbers, same method every run (median of N).
//
//   node scripts/perf.mjs search [--runs 5]   place search latency
//   node scripts/perf.mjs start  [--runs 5]   cold start on a device/emulator
//   node scripts/perf.mjs bundle <exportDir>  JS bundle + asset size
//
// search: times Photon (the app's fallback) for a fixed query set, biased to
//   a fixed point. Set PERF_PLACES_URL + PERF_PLACES_KEY (the project URL and
//   anon key) to also time the `places` proxy the app calls first.
// start: `am start -W` after force-stop, so it's a true cold start. Use a
//   release build: a debug build loads JS from Metro and measures that instead.
//   Pick the device with ANDROID_SERIAL.
// bundle: run `npx expo export --platform android --output-dir <dir>` first.

import { execFileSync } from "node:child_process";
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const args = process.argv.slice(2);
const cmd = args[0];
const runsAt = args.indexOf("--runs");
const RUNS = runsAt > -1 ? Number(args[runsAt + 1]) : 5;
const AT = { lat: 19.076, lng: 72.8777 };
const QUERIES = ["coffee", "petrol station", "railway station", "phoenix mall"];

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};
const row = (label, ms, failed = 0) =>
  ms.length === 0
    ? console.log(`${label.padEnd(34)} all ${failed} failed`)
    : console.log(`${label.padEnd(34)} median ${String(Math.round(median(ms))).padStart(5)} ms   min ${Math.round(Math.min(...ms))}   max ${Math.round(Math.max(...ms))}${failed ? `   ${failed} failed` : ""}`);

async function time(fn) {
  const t = performance.now();
  await fn();
  return performance.now() - t;
}

async function search() {
  for (const q of QUERIES) {
    const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=6&lat=${AT.lat}&lon=${AT.lng}`;
    const ms = [];
    let failed = 0;
    for (let i = 0; i < RUNS; i++) {
      // Public instance, fair-use limits: pace requests like a person typing.
      await new Promise((r) => setTimeout(r, 1000));
      const t = performance.now();
      const r = await fetch(url, { headers: { "User-Agent": "buds-perf-script" } }).catch(() => null);
      if (r?.ok) {
        await r.json();
        ms.push(performance.now() - t);
      } else failed++;
    }
    row(`photon  "${q}"`, ms, failed);
  }
  const base = process.env.PERF_PLACES_URL;
  const key = process.env.PERF_PLACES_KEY;
  if (!base || !key) {
    console.log("(places proxy skipped: set PERF_PLACES_URL and PERF_PLACES_KEY)");
    return;
  }
  for (const q of QUERIES) {
    const ms = [];
    for (let i = 0; i < RUNS; i++) {
      ms.push(
        await time(async () => {
          const r = await fetch(`${base}/functions/v1/places`, {
            method: "POST",
            headers: { "Content-Type": "application/json", apikey: key, Authorization: `Bearer ${key}` },
            body: JSON.stringify({ q, lat: AT.lat, lng: AT.lng, limit: 6 }),
          });
          await r.text();
        }),
      );
    }
    row(`proxy   "${q}"`, ms);
  }
}

function start() {
  const adb = (...a) => execFileSync("adb", a, { encoding: "utf8" });
  const pkg = "com.buds.app";
  const ms = [];
  for (let i = 0; i < RUNS; i++) {
    adb("shell", "am", "force-stop", pkg);
    execFileSync(process.platform === "win32" ? "timeout" : "sleep", process.platform === "win32" ? ["/t", "2", "/nobreak"] : ["2"]);
    const out = adb("shell", "am", "start", "-W", "-n", `${pkg}/.MainActivity`);
    const m = /TotalTime:\s*(\d+)/.exec(out);
    if (m) ms.push(Number(m[1]));
  }
  if (ms.length === 0) throw new Error("no TotalTime from am start -W");
  row("cold start (first frame)", ms);
  console.log("First frame only. Time to interactive per route comes from EAS Observe (tti, nav_tti).");
}

function bundle(dir) {
  const walk = (d) =>
    readdirSync(d).flatMap((f) => {
      const p = join(d, f);
      return statSync(p).isDirectory() ? walk(p) : [{ p, size: statSync(p).size }];
    });
  const files = walk(dir);
  const kb = (n) => `${(n / 1024).toFixed(0)} KB`;
  const js = files.filter((f) => /\.(hbc|js)$/.test(f.p));
  const assets = files.filter((f) => !/\.(hbc|js|map|json)$/.test(f.p));
  console.log(`JS bundle      ${kb(js.reduce((a, f) => a + f.size, 0))}  (${js.map((f) => f.p.split(/[\\/]/).pop()).join(", ")})`);
  console.log(`assets         ${kb(assets.reduce((a, f) => a + f.size, 0))}  (${assets.length} files)`);
  const big = [...assets].sort((a, b) => b.size - a.size).slice(0, 5);
  for (const f of big) console.log(`  ${kb(f.size).padStart(8)}  ${f.p.slice(dir.length + 1)}`);
}

if (cmd === "search") await search();
else if (cmd === "start") start();
else if (cmd === "bundle" && args[1]) bundle(args[1]);
else {
  console.error("Usage: node scripts/perf.mjs search|start [--runs N] | bundle <exportDir>");
  process.exit(1);
}
