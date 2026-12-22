import { readdirSync, readFileSync } from "fs";
import { join, relative, sep } from "path";

import { cardTints, memberPalette, onHue, pair, palettes, type Palette, type Scheme } from "@/constants/theme";
import { MAP_PALETTES } from "@/services/map/basemap";

// The color system's rules (docs/design.md "Color"). A change that breaks one
// fails here instead of being noticed on a phone. Ratios are WCAG contrast.

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const TEXT = 4.5;
const MARK = 3;
const SCHEMES: Scheme[] = ["dark", "light"];
const GREYS = ["bg", "surface", "surfaceAlt"] as const;

/** Every pair below the floor, by name, so a failure says what to fix. */
const below = (floor: number, pairs: [string, string, string][]) =>
  pairs.map(([name, a, b]) => ({ name, ratio: Number(contrast(a, b).toFixed(2)) })).filter((p) => p.ratio < floor);

describe.each(SCHEMES)("%s palette", (scheme) => {
  const c: Palette = palettes[scheme];

  it("keeps words and icons readable on every grey", () => {
    const words = ["text", "textDim", "accentText", "dangerText", "successText"] as const;
    expect(below(TEXT, words.flatMap((w) => GREYS.map((g): [string, string, string] => [`${w} on ${g}`, c[w], c[g]])))).toEqual([]);
  });

  it("keeps labels readable on filled buttons and badges", () => {
    expect(
      below(TEXT, [
        ["onPrimary on primary", c.onPrimary, c.primary],
        ["onStatus on danger", c.onStatus, c.danger],
        ["onWarning on warning", c.onWarning, c.warning],
        ["selected chip", c.bg, c.text],
        ["re-center chip", c.onPrimary, c.accent],
      ]),
    ).toEqual([]);
    // Icons only: the check badge and the pin's glyph.
    expect(below(MARK, [["onStatus on success", c.onStatus, c.success], ["glyph on accent", onHue.glyph, c.accent]])).toEqual([]);
  });

  it("shows the Pair and status fills on the page and on cards", () => {
    const marks = { "pair blue": pair.blue, "pair teal": pair.teal, accent: c.accent, danger: c.danger };
    expect(
      below(
        MARK,
        Object.entries(marks).flatMap(([n, v]) => (["bg", "surface"] as const).map((g): [string, string, string] => [`${n} on ${g}`, v, c[g]])),
      ),
    ).toEqual([]);
  });

  it("separates the greys by fill alone, one direction, without jumps", () => {
    const steps = [c.bg, c.surface, c.surfaceAlt, c.raised];
    const ratios = steps.slice(1).map((s, i) => contrast(steps[i], s));
    const floor = scheme === "dark" ? 1.15 : 1.07;
    for (const r of ratios) {
      expect(r).toBeGreaterThanOrEqual(floor);
      expect(r).toBeLessThan(1.35);
    }
  });

  it("keeps words readable on the idea cards", () => {
    expect(below(TEXT, Object.entries(cardTints[scheme]).map(([n, t]): [string, string, string] => [n, c.text, t]))).toEqual([]);
  });
});

it("is soft in the dark: no pure black page, no pure white text", () => {
  expect(luminance(palettes.dark.bg)).toBeGreaterThan(luminance("#0F0F0F"));
  expect(luminance(palettes.dark.text)).toBeLessThan(luminance("#F5F5F5"));
});

it("opens on the page's own color: app.json matches the theme", () => {
  const config = readFileSync(join(__dirname, "..", "..", "..", "app.json"), "utf8");
  const splash = config.slice(config.indexOf('"expo-splash-screen"'), config.indexOf('"@maplibre/'));
  expect([...splash.matchAll(/"backgroundColor": "(#\w+)"/g)].map((m) => m[1])).toEqual([palettes.light.bg, palettes.dark.bg]);
});

it("gives the room panel an edge against the dark map", () => {
  expect(contrast(palettes.dark.floating, MAP_PALETTES.dark.land)).toBeGreaterThanOrEqual(1.12);
});

it("keeps ETA labels readable on every person's color", () => {
  expect(below(TEXT, memberPalette.map((h): [string, string, string] => [h, onHue.label, h]))).toEqual([]);
  expect(below(MARK, memberPalette.map((h): [string, string, string] => [`${h} ring`, h, palettes.dark.surface]))).toEqual([]);
});

it("keeps the Pair's eyes visible and its colors apart from people's", () => {
  expect(below(MARK, [["eyes on blue", pair.face, pair.blue], ["eyes on teal", pair.face, pair.teal]])).toEqual([]);
  expect(memberPalette).not.toContain(pair.blue);
  expect(memberPalette).not.toContain(pair.teal);
});

it("keeps colors in the theme: no hex or rgba in screens and components", () => {
  const src = join(__dirname, "..", "..");
  // The theme and map palettes, traced art, the QR code (scanners need black
  // on white), the Android notification tint (read outside React) and the
  // trip notification (an isolated runtime with no imports, on system greys).
  const allowed = [
    "constants/theme.ts",
    "services/map/basemap.ts",
    "components/illustrations/",
    "app/room/[id]/invite.tsx",
    "services/location/backgroundTask.ts",
    "widgets/trip-notification.tsx",
  ];
  const stray = readdirSync(src, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile() && /\.tsx?$/.test(f.name))
    .map((f) => join(f.parentPath, f.name))
    .filter((f) => !f.includes("__tests__") && !/\.test\.tsx?$/.test(f))
    .map((f) => ({ f, name: relative(src, f).split(sep).join("/") }))
    .filter(({ name }) => !allowed.some((a) => name.startsWith(a)))
    .filter(({ f }) => /["'`](#[0-9a-f]{3,8}|rgba?\([^"'`]*\))["'`]/i.test(readFileSync(f, "utf8")))
    .map(({ name }) => name);
  expect(stray).toEqual([]);
});
