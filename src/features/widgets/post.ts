import { isRunningInExpoGo } from "expo";
import { Appearance, AppState, Platform } from "react-native";

import { stopTime } from "@/features/event/itinerary";
import { getActiveRoom } from "@/lib/activeRoom";
import { reportError } from "@/lib/monitoring";
import { loadSafely, withoutNulls } from "@/lib/nativeWidgets";
import { usePlannedStore } from "@/stores/plannedStore";
import { useRecentsStore } from "@/stores/recentsStore";
import { buildRestViews, type TripView, type TripWidgetProps } from "./build";

// Hands the widgets what to show. No timers of its own: the room session
// calls live() on its clock while a trip runs, the lists call rest() when
// they change.

/** A widget redraw wakes the launcher: at most this often for small moves. */
export const LIVE_GAP_MS = 60_000;
/** How often a running trip is looked at. */
export const LOOK_GAP_MS = 15_000;
/** Same picture for this long: post again, so it doesn't look abandoned. */
export const HEARTBEAT_MS = 20 * 60_000;

export type PostWidgets = (props: TripWidgetProps) => void;

let ready: boolean | null = null;
const postNative: PostWidgets = (props) => {
  if (ready === false || Platform.OS !== "android" || isRunningInExpoGo()) return;
  try {
    // Lazy: an APK from before the widgets (or a test) must not crash here.
    /* eslint-disable @typescript-eslint/no-require-imports */
    const trip = loadSafely(() => (require("@/widgets/trip") as typeof import("@/widgets/trip")).default);
    const pair = loadSafely(() => (require("@/widgets/pair") as typeof import("@/widgets/pair")).default);
    // Loading it is what stores the newest layout.
    if (!ready) loadSafely(() => require("@/widgets/start"));
    /* eslint-enable @typescript-eslint/no-require-imports */
    const plain = withoutNulls(props);
    trip.updateSnapshot(plain);
    pair.updateSnapshot(plain);
    ready = true;
  } catch (e) {
    ready = false;
    reportError(e, { where: "widgets" });
  }
};

/** What's visible: how long it holds isn't. */
const signature = (views: TripView[]) => JSON.stringify(views.map((v) => ({ ...v, untilMs: 0 })));

/** Decides when to post. `post` is a seam for tests. */
export function createTripWidgets(post: PostWidgets = postNative) {
  let shown: string | null = null;
  let kind: TripView["kind"] | null = null;
  let postedAt = -Infinity;
  let lookedAt = -Infinity;
  let live: TripView[] | null = null;

  const send = (views: TripView[], nowMs: number) => {
    shown = signature(views);
    kind = views[0].kind;
    postedAt = nowMs;
    post({ views });
  };

  return {
    /** Ask before building the views: the room session ticks every 5 s. */
    due: (nowMs: number): boolean => nowMs - lookedAt >= LOOK_GAP_MS,
    live(views: TripView[], nowMs: number): void {
      live = views;
      lookedAt = nowMs;
      const sig = signature(views);
      if (sig === shown && nowMs - postedAt < HEARTBEAT_MS) return;
      // Arriving is worth a redraw at once; a dot moving along isn't.
      if (views[0].kind === kind && nowMs - postedAt < LIVE_GAP_MS) return;
      send(views, nowMs);
    },
    /** The home screen is about to be looked at: what it says can't wait. */
    glance(): void {
      lookedAt = -Infinity;
      postedAt = -Infinity;
    },
    endLive(): void {
      live = null;
      lookedAt = -Infinity;
    },
    rest(views: TripView[], nowMs: number): void {
      if (live) return;
      if (signature(views) === shown && nowMs - postedAt < HEARTBEAT_MS) return;
      send(views, nowMs);
    },
  };
}

export const tripWidgets = createTripWidgets();

/** Reads the lists and shows what's next. */
export async function refreshRestWidgets(): Promise<void> {
  const planned = usePlannedStore.getState().planned;
  const recents = useRecentsStore.getState().recents;
  // Not loaded yet: "No trips planned" would be a guess.
  if (!planned || !recents) return;
  const active = await getActiveRoom();
  const nowMs = Date.now();
  tripWidgets.rest(buildRestViews({ active, planned, recents, nowMs, formatTime: stopTime }), nowMs);
}

/** Draws all four again as they are, in the theme's new colors. */
function redrawAll(): void {
  if (!ready) return;
  try {
    /* eslint-disable @typescript-eslint/no-require-imports */
    for (const w of [
      loadSafely(() => (require("@/widgets/trip") as typeof import("@/widgets/trip")).default),
      loadSafely(() => (require("@/widgets/pair") as typeof import("@/widgets/pair")).default),
      loadSafely(() => (require("@/widgets/start") as typeof import("@/widgets/start")).default),
      loadSafely(() => (require("@/widgets/memory") as typeof import("@/widgets/memory")).default),
    ])
      w.reload();
    /* eslint-enable @typescript-eslint/no-require-imports */
  } catch (e) {
    reportError(e, { where: "widget theme" });
  }
}

/** Keeps the widgets in step between trips. Returns its stop function. */
export function startWidgets(): () => void {
  if (Platform.OS !== "android") return () => {};
  const refresh = () => void refreshRestWidgets();
  const unsubs = [usePlannedStore.subscribe(refresh), useRecentsStore.subscribe(refresh)];
  const app = AppState.addEventListener("change", (s) => {
    if (s === "active") refresh();
    else if (s === "background") tripWidgets.glance();
  });
  // Android remembers the new theme a moment after we do.
  let repaint: ReturnType<typeof setTimeout> | null = null;
  const theme = Appearance.addChangeListener(() => {
    if (repaint) clearTimeout(repaint);
    repaint = setTimeout(redrawAll, 500);
  });
  refresh();
  return () => {
    if (repaint) clearTimeout(repaint);
    theme.remove();
    for (const u of unsubs) u();
    app.remove();
  };
}
