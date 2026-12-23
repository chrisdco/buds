import { formatDistanceM, type DistanceUnit } from "@/lib/geo";
import { formatDurationS } from "@/lib/time";
import type { RecapStats } from "@/lib/tripRecap";

// The recap card's drawing: the shape of the way you went, without a map,
// so the picture doesn't tell anyone where it was.

const MAX_POINTS = 60;

export interface RouteShape {
  d: string;
  start: { x: number; y: number };
  end: { x: number; y: number };
}

/**
 * The path turned so its long side lies flat, then fitted in the box. It
 * runs left to right. Null when there's nothing to draw.
 */
export function routeShape(pts: readonly (readonly [number, number])[], w: number, h: number, pad: number): RouteShape | null {
  if (pts.length < 2) return null;
  const step = Math.max(1, Math.ceil(pts.length / MAX_POINTS));
  const some = pts.filter((_, i) => i % step === 0 || i === pts.length - 1);
  const k = Math.cos((some[0][0] * Math.PI) / 180);
  const xy = some.map(([lat, lng]) => ({ x: lng * k, y: -lat }));
  const mx = xy.reduce((a, p) => a + p.x, 0) / xy.length;
  const my = xy.reduce((a, p) => a + p.y, 0) / xy.length;
  let xx = 0;
  let yy = 0;
  let cross = 0;
  for (const p of xy) {
    xx += (p.x - mx) ** 2;
    yy += (p.y - my) ** 2;
    cross += (p.x - mx) * (p.y - my);
  }
  let turn = -0.5 * Math.atan2(2 * cross, xx - yy);
  const spin = (a: number) => xy.map((p) => ({ x: (p.x - mx) * Math.cos(a) - (p.y - my) * Math.sin(a), y: (p.x - mx) * Math.sin(a) + (p.y - my) * Math.cos(a) }));
  let flat = spin(turn);
  if (flat[0].x > flat[flat.length - 1].x) {
    turn += Math.PI;
    flat = spin(turn);
  }
  const xs = flat.map((p) => p.x);
  const ys = flat.map((p) => p.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const scale = Math.min((w - pad * 2) / (x1 - x0 || Infinity), (h - pad * 2) / (y1 - y0 || Infinity));
  if (!(scale > 0)) return null;
  const at = flat.map((p) => ({
    x: Number((w / 2 + (p.x - (x0 + x1) / 2) * scale).toFixed(1)),
    y: Number((h / 2 + (p.y - (y0 + y1) / 2) * scale).toFixed(1)),
  }));
  // Curves through the midpoints: a phone's zigzag reads as a road.
  let d = `M${at[0].x} ${at[0].y}`;
  for (let i = 1; i < at.length - 1; i++) {
    d += `Q${at[i].x} ${at[i].y} ${((at[i].x + at[i + 1].x) / 2).toFixed(1)} ${((at[i].y + at[i + 1].y) / 2).toFixed(1)}`;
  }
  const end = at[at.length - 1];
  return { d: `${d}L${end.x} ${end.y}`, start: at[0], end };
}

/** "96 km with 5 buds" */
export function cardLine(stats: RecapStats, unit: DistanceUnit): string {
  const buds = stats.people - 1;
  const what =
    stats.distanceM != null ? formatDistanceM(stats.distanceM, unit) : stats.durationMs != null ? formatDurationS(stats.durationMs / 1000) : null;
  const who = buds > 0 ? `with ${buds} ${buds === 1 ? "bud" : "buds"}` : null;
  const line = [what, who].filter(Boolean).join(" ");
  return line.charAt(0).toUpperCase() + line.slice(1);
}
