import { isRunningInExpoGo } from "expo";
import { Platform } from "react-native";

import type { Album } from "@/features/photos/album";
import type { ActiveRoomRef } from "@/lib/activeRoom";
import { reportError } from "@/lib/monitoring";
import { loadSafely, withoutNulls } from "@/lib/nativeWidgets";
import { usePhotosStore } from "@/stores/photosStore";
import { useRecentsStore } from "@/stores/recentsStore";

// The Trip photos widget: one photo from a past trip, another each day. Like
// the other widgets it can't run app code, so it's handed a week or so of
// days ahead and moves along by itself.

export interface MemoryView {
  /** Shown until this time (epoch ms); null for good. */
  untilMs?: number | null;
  /** A file on this phone; null draws the Pair instead. */
  uri?: string | null;
  title: string;
  /** Month and year: still true whenever it's looked at. */
  when: string;
  url: string;
}
export interface MemoryWidgetProps {
  views: MemoryView[];
}

const DAYS = 10;
const DAY_MS = 86_400_000;

const NONE: MemoryView = { untilMs: null, uri: null, title: "Trip photos", when: "They'll show up here", url: "buds://" };

/** Midnight, `days` from now, on this phone's clock. */
function midnight(nowMs: number, days: number): number {
  const d = new Date(nowMs);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days).getTime();
}

/**
 * Goes round the trips, newest first, and within each trip round its
 * photos. Which one falls on which day depends only on the date, so opening
 * the app doesn't shuffle today's.
 */
export function buildMemoryViews(args: {
  recents: ActiveRoomRef[];
  albums: Record<string, Album>;
  thumbs: Record<string, string>;
  nowMs: number;
}): MemoryView[] {
  const { recents, albums, thumbs, nowMs } = args;
  const trips = recents
    .map((r) => ({ r, uris: (albums[r.id]?.photos ?? []).map((p) => thumbs[p.id]).filter((u): u is string => !!u) }))
    .filter((t) => t.uris.length > 0);
  if (trips.length === 0) return [NONE];
  const today = Math.round(midnight(nowMs, 0) / DAY_MS);
  const only = trips.length === 1 && trips[0].uris.length === 1;
  return Array.from({ length: only ? 1 : DAYS }, (_, i) => {
    const n = today + i;
    const { r, uris } = trips[n % trips.length];
    const at = r.startedAtMs ?? r.endedAtMs ?? r.lastAtMs;
    return {
      untilMs: only || i === DAYS - 1 ? null : midnight(nowMs, i + 1),
      uri: uris[Math.floor(n / trips.length) % uris.length],
      title: r.name,
      when: at != null ? new Date(at).toLocaleDateString(undefined, { month: "long", year: "numeric" }) : "",
      url: `buds://album/${r.id}`,
    };
  });
}

let broken = false;
let shown = "";

function post(views: MemoryView[]): void {
  if (broken || isRunningInExpoGo()) return;
  const next = JSON.stringify(views);
  if (next === shown) return;
  try {
    // Lazy, like post.ts: an APK without this widget must not crash here.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const memory = loadSafely(() => (require("@/widgets/memory") as typeof import("@/widgets/memory")).default);
    memory.updateSnapshot(withoutNulls({ views }));
    shown = next;
  } catch (e) {
    broken = true;
    reportError(e, { where: "memory widget" });
  }
}

/** Follows the photos and the trip list. Returns its stop function. */
export function startMemoryWidget(): () => void {
  if (Platform.OS !== "android") return () => {};
  let timer: ReturnType<typeof setTimeout> | null = null;
  const refresh = () => {
    if (timer) return;
    // Photos land one by one: draw once they've settled.
    timer = setTimeout(() => {
      timer = null;
      const recents = useRecentsStore.getState().recents;
      const { albums, thumbs } = usePhotosStore.getState();
      if (recents) post(buildMemoryViews({ recents, albums, thumbs, nowMs: Date.now() }));
    }, 1_500);
  };
  const unsubs = [usePhotosStore.subscribe(refresh), useRecentsStore.subscribe(refresh)];
  refresh();
  return () => {
    if (timer) clearTimeout(timer);
    for (const u of unsubs) u();
  };
}
