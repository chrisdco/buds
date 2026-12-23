// Runs the real layouts at real sizes, in every state. The Android renderer
// drops children past 10 and ignores a NaN size without a word, so it's
// checked here. WIDGET_PREVIEW=<file.html> also draws them as a page.
import { writeFileSync } from "node:fs";
import type { ReactElement, ReactNode } from "react";

import type { TripView } from "@/features/widgets/build";

type Mod = { m: string; a: (number | string)[] };
type Layout = (props: object, env: object) => ReactElement<Record<string, unknown>>;

jest.mock("expo-widgets", () => ({ createWidget: (name: string, layout: unknown, initial: unknown) => ({ name, layout, initial }) }));

// Babel ships a "widget" function as source text, run on the phone where only
// Expo UI is in scope. Run it the same way, so a stray import fails here too.
const jsx = (type: string, props: Record<string, unknown>) => ({ type, props });
const scope: Record<string, unknown> = { jsx, jsxs: jsx, jsxDEV: jsx, _jsx: jsx, _jsxs: jsx, _jsxDEV: jsx, _jsxFileName: "widget" };
for (const c of ["Box", "Column", "Image", "Row", "Text"]) scope[c] = c;
for (const m of ["background", "cornerRadius", "fillMaxSize", "height", "openURL", "padding", "size", "width"]) scope[m] = (...a: unknown[]) => ({ m, a });

const load = (m: { default: unknown }) => {
  const w = m.default as { layout: string; initial: object };
  expect(typeof w.layout).toBe("string");
  // The bridge throws on a null inside these (lib/nativeWidgets.ts).
  expect(JSON.stringify(w.initial)).not.toContain("null");
  return { initial: w.initial, layout: new Function(...Object.keys(scope), `return (${w.layout})`)(...Object.values(scope)) as Layout };
};
/* eslint-disable @typescript-eslint/no-require-imports */
const trip = load(require("@/widgets/trip"));
const pair = load(require("@/widgets/pair"));
const start = load(require("@/widgets/start"));
const memory = load(require("@/widgets/memory"));
/* eslint-enable @typescript-eslint/no-require-imports */

const base: TripView = {
  untilMs: null, kind: "live", eyebrow: "Bastian, Bandra West", headline: "You arrive 12:52 PM", side: "1 of 5 there",
  foot: "Kabir is last, 1:10 PM", cta: "Open map", url: "buds://room/r1", pose: "moving", pairTop: "1 of 5 there", pairMain: "On the way",
  dots: [
    { label: "K", color: "#6285A3", at: 0.2 }, { label: "You", color: "#90BE6D", at: 0.4 }, { label: "A", color: "#F15BB5", at: 0.45 },
    { label: "R", color: "#F8961E", at: 0.8 }, { label: "Z", color: "#00BBF9", at: 1 },
  ],
};
const VIEWS: Record<string, TripView> = {
  live: base,
  close: { ...base, headline: "You're close", cta: "Check in", side: "2 of 5 there" },
  there: { ...base, headline: "Everyone's here", side: null, foot: "Rohan was first", pose: "together", pairTop: "Bastian, Bandra West", pairMain: "Together", dots: base.dots.map((d) => ({ ...d, at: 1 })) },
  setOff: { ...base, dots: base.dots.map((d) => ({ ...d, at: 0 })), side: "0 of 5 there" },
  long: { ...base, eyebrow: "Chhatrapati Shivaji Maharaj International Airport Terminal 2", foot: "Bartholomew arrives 12:52 PM", side: "3 of 10 at the stop" },
  next: { ...base, kind: "next", eyebrow: "Next trip", headline: "Juhu Beach", side: null, foot: "Friday 6:00 PM", cta: "See plan", dots: [], pose: "waiting", pairTop: "Juhu Beach", pairMain: "Friday 6:00 PM" },
  idle: { ...base, kind: "idle", eyebrow: "No trips planned", headline: "Where to next?", side: null, foot: "Last: Alibaug weekend", cta: "Start a trip", dots: [], pose: "asleep", pairTop: "No trips planned", pairMain: "Resting" },
};

const kids = (n: ReactNode): ReactElement<Record<string, unknown>>[] =>
  Array.isArray(n) ? n.flatMap(kids) : n && typeof n === "object" && "type" in n ? [n as ReactElement<Record<string, unknown>>] : [];

function check(n: ReactElement<Record<string, unknown>>, path = "root"): string[] {
  const type = String(n.type);
  const out: string[] = [];
  const children = type === "Text" ? [] : kids(n.props.children as ReactNode);
  if (children.length > 10) out.push(`${path}: ${children.length} children`);
  for (const { m, a } of (n.props.modifiers ?? []) as Mod[]) {
    if (a.some((v) => typeof v === "number" && !(v >= 0))) out.push(`${path}: ${m}(${a.join()})`);
  }
  return [...out, ...children.flatMap((c, i) => check(c, `${path}>${String(c.type)}${i}`))];
}

const SIZES = { trip: [[250, 96], [320, 130], [364, 176], [360, 236], [412, 220]], pair: [[110, 110], [160, 160], [178, 200], [364, 176]], start: [[250, 48], [320, 72], [364, 88], [412, 104]] };

describe.each(["light", "dark"])("in %s", (colorScheme) => {
  it.each(Object.keys(VIEWS))("draws %s within the renderer's limits at every size", (name) => {
    for (const [width, height] of SIZES.trip) expect(check(trip.layout({ views: [VIEWS[name]] }, { colorScheme, width, height }))).toEqual([]);
    for (const [width, height] of SIZES.pair) expect(check(pair.layout({ views: [VIEWS[name]] }, { colorScheme, width, height }))).toEqual([]);
  });

  it("draws Start, and what a widget shows before Buds ever ran", () => {
    for (const [width, height] of SIZES.start) expect(check(start.layout({}, { colorScheme, width, height }))).toEqual([]);
    expect(check(trip.layout(trip.initial, { colorScheme }))).toEqual([]);
    expect(check(pair.layout(pair.initial, { colorScheme }))).toEqual([]);
  });
});

it.each(["light", "dark"])("draws Trip photos at every size, with and without a photo, in %s", (colorScheme) => {
  const v = { untilMs: null, uri: "file:///p.jpg", title: "Alibaug weekend with everyone from college", when: "December 2026", url: "buds://album/r" };
  for (const [width, height] of SIZES.pair) {
    expect(check(memory.layout({ views: [v] }, { colorScheme, width, height }))).toEqual([]);
    expect(check(memory.layout(memory.initial, { colorScheme, width, height }))).toEqual([]);
  }
  expect(JSON.stringify(memory.layout({ views: [v] }, { colorScheme }))).toContain("file:///p.jpg");
});

it("sits the Pair on a road nobody is on, where there's height for it", () => {
  const at = (v: TripView, height: number) => JSON.stringify(trip.layout({ views: [v] }, { width: 360, height }));
  expect(at(VIEWS.idle, 236)).toContain("buds_widget_pair_asleep");
  expect(at(VIEWS.next, 236)).toContain("buds_widget_pair_waiting");
  expect(at(VIEWS.idle, 160)).not.toContain("buds_widget_pair");
  expect(at(base, 236)).not.toContain("buds_widget_pair");
});

it("moves on to the next view when time runs out", () => {
  const views = [{ ...base, untilMs: Date.now() - 1 }, VIEWS.idle];
  expect(JSON.stringify(trip.layout({ views }, { width: 364, height: 176 }))).toContain("Where to next?");
});

// ---- A page to look at ----
function html(n: ReactElement<Record<string, unknown>>, art: Record<string, string>): string {
  const type = String(n.type);
  const p = n.props;
  const s: string[] = ["box-sizing:border-box", "flex:none", "position:relative"];
  for (const { m, a } of (p.modifiers ?? []) as Mod[]) {
    if (m === "size") s.push(`width:${a[0]}px;height:${a[1]}px`);
    else if (m === "width" || m === "height") s.push(`${m}:${a[0]}px`);
    else if (m === "fillMaxSize") s.push("width:100%;height:100%");
    else if (m === "background") s.push(`background:${a[0]}`);
    else if (m === "cornerRadius") s.push(`border-radius:${a[0]}px`);
    else if (m === "padding") s.push(`padding:${a[1]}px ${a[2]}px ${a[3]}px ${a[0]}px`);
  }
  if (type === "Text") {
    const t = (p.style ?? {}) as Record<string, string | number>;
    s.push(`color:${p.color};font-size:${t.fontSize}px;font-weight:${t.fontWeight ?? 400};text-align:${t.textAlign ?? "left"};line-height:1.25;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%`);
    return `<div style="${s.join(";")}">${([] as unknown[]).concat(p.children as never).join("")}</div>`;
  }
  if (type === "Image") {
    const name = (p.source as { uri: string }).uri;
    return `<div style="${s.join(";")};color:${p.tint ?? "#fff"}">${art[name].replaceAll("TINT", p.tint ? "currentColor" : "#FFFFFF")}</div>`;
  }
  const inner = kids(p.children as ReactNode).map((c) => html(c, art));
  if (type === "Box") {
    const al = String(p.contentAlignment ?? "topStart");
    const y = /^bottom/.test(al) ? "end" : /^top/.test(al) ? "start" : "center";
    const x = /Start$/.test(al) ? "start" : /End$/.test(al) ? "end" : "center";
    return `<div style="${s.join(";")};display:grid;place-items:${y} ${x}">${inner.map((c) => `<div style="grid-area:1/1">${c}</div>`).join("")}</div>`;
  }
  const row = type === "Row";
  const cross = row ? p.verticalAlignment : p.horizontalAlignment;
  s.push(`display:flex;flex-direction:${row ? "row" : "column"};align-items:${cross === "center" ? "center" : "flex-start"}`);
  if (p.verticalArrangement === "center") s.push("justify-content:center");
  return `<div style="${s.join(";")}">${inner.join("")}</div>`;
}

const target = process.env.WIDGET_PREVIEW;
(target ? it : it.skip)("writes the preview page", () => {
  const { readdirSync, readFileSync } = jest.requireActual<typeof import("node:fs")>("node:fs");
  const dir = "plugins/widget-res/res/drawable";
  const art: Record<string, string> = {};
  for (const f of readdirSync(dir)) {
    const x = readFileSync(`${dir}/${f}`, "utf8");
    if (!x.includes("<vector")) continue;
    const [, w, h] = /viewportWidth="(\d+)" android:viewportHeight="(\d+)"/.exec(x)!;
    const paths = [...x.matchAll(/<path (.*?) \/>/g)].map(([, a]) => {
      const g = (k: string) => new RegExp(`android:${k}="([^"]*)"`).exec(a)?.[1];
      const color = (c?: string) => (w === "24" ? "TINT" : c);
      return g("strokeColor")
        ? `<path d="${g("pathData")}" fill="none" stroke="${g("strokeColor")}" stroke-width="${g("strokeWidth")}" stroke-linecap="round"/>`
        : `<path d="${g("pathData")}" fill="${color(g("fillColor"))}"/>`;
    });
    art[f.replace(".xml", "")] = `<svg viewBox="0 0 ${w} ${h}" style="width:100%;height:100%;display:block">${paths.join("")}</svg>`;
  }
  const tile = (w: number, h: number, body: string) => `<div style="width:${w}px;height:${h}px;flex:none">${body}</div>`;
  const side = (colorScheme: string) => {
    const at = (l: Layout, props: object, [width, height]: number[]) => tile(width, height, html(l(props, { colorScheme, width, height }), art));
    return `<section style="background:${colorScheme === "dark" ? "#2b3a49" : "#c9d6df"}">${Object.values(VIEWS)
      .map((v) => `<div>${at(trip.layout, { views: [v] }, SIZES.trip[2])}${at(pair.layout, { views: [v] }, SIZES.pair[1])}</div>`)
      .join("")}<div>${at(trip.layout, { views: [base] }, SIZES.trip[0])}${at(trip.layout, { views: [base] }, SIZES.trip[1])}</div><div>${at(trip.layout, { views: [VIEWS.idle] }, SIZES.trip[3])}${at(trip.layout, { views: [VIEWS.next] }, SIZES.trip[3])}</div><div>${at(start.layout, {}, SIZES.start[2])}${at(pair.layout, { views: [VIEWS.there] }, SIZES.pair[0])}</div></section>`;
  };
  writeFileSync(target!, `<!doctype html><meta charset="utf-8"><style>body{margin:0;display:flex;font-family:Roboto,Arial,sans-serif}section{padding:20px;display:grid;gap:14px}section>div{display:flex;gap:14px}</style>${side("dark")}${side("light")}`);
});
