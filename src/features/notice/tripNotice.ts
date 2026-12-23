import { isRunningInExpoGo } from "expo";
import { Platform } from "react-native";

import { reportError } from "@/lib/monitoring";
import { loadSafely, withoutNulls } from "@/lib/nativeWidgets";
import type { TripNoticeProps } from "./build";

// Posts the trip summary into the location service's notification, at most
// every MIN_GAP_MS and only when something visible changed. No timers: the
// room session calls update() on its own clock (every 5 s while a trip
// runs), which also flushes whatever the gap held back.

/** The running location service's own notification (patches/expo-widgets). */
const NOTICE_ID = "service";
export const MIN_GAP_MS = 15_000;

type Factory = typeof import("@/widgets/trip-notification").default;
export type NoticeAction = "here" | "share";

let factory: Factory | null | undefined;
function getFactory(): Factory | null {
  if (factory !== undefined) return factory;
  factory = null;
  if (Platform.OS !== "android" || isRunningInExpoGo()) return null;
  try {
    // Lazy: an APK without the widgets module (or a test) must not crash here.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    factory = loadSafely(() => (require("@/widgets/trip-notification") as typeof import("@/widgets/trip-notification")).default);
  } catch (e) {
    factory = null;
    reportError(e, { where: "trip notification" });
  }
  return factory;
}

export type PostNotice = (props: TripNoticeProps, roomId: string) => Promise<void>;

const postNative: PostNotice = async (props, roomId) => {
  const f = getFactory();
  if (!f) return;
  await f.post(withoutNulls(props), {
    id: NOTICE_ID,
    ongoing: true,
    autoCancel: false,
    alertOnlyOnce: true,
    title: props.label,
    text: props.people ?? props.headline,
    url: `buds://room/${roomId}`,
  });
};

/** Decides when to post. `post` is a seam for tests. */
export function createTripNotice(post: PostNotice = postNative) {
  let shown: string | null = null;
  let lastAt = -Infinity;
  const due = (nowMs: number) => nowMs - lastAt >= MIN_GAP_MS;
  return {
    /** False inside the gap, so callers can skip building the props. */
    due,
    update(props: TripNoticeProps | null, roomId: string, nowMs: number): void {
      if (!props) return;
      const sig = JSON.stringify([roomId, props]);
      if (sig === shown || !due(nowMs)) return;
      shown = sig;
      lastAt = nowMs;
      // Rejects while the service isn't running or notifications are off:
      // forget it, so the next round past the gap tries again.
      post(props, roomId).catch(() => {
        if (shown === sig) shown = null;
      });
    },
    /** The next update posts at once: a button press, or a restarted service. */
    invalidate(): void {
      shown = null;
      lastAt = -Infinity;
    },
  };
}

export const tripNotice = createTripNotice();

/** Buttons in the notification; the service keeps the app alive to hear them. */
export function subscribeNoticeActions(onAction: (a: NoticeAction) => void): () => void {
  if (!getFactory()) return () => {};
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { addUserInteractionListener } = require("expo-widgets") as typeof import("expo-widgets");
    const sub = addUserInteractionListener((e) => {
      if (e.source !== "Trip") return;
      if (e.target === "trip-here") onAction("here");
      else if (e.target === "trip-share") onAction("share");
    });
    return () => sub.remove();
  } catch {
    return () => {};
  }
}
