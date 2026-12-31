import { AppState } from "react-native";

import { createAlertEngine, type LocalAlert } from "@/events/alertEngine";
import { createArrivalDetector, type ArrivalDetector } from "@/events/arrivalDetector";
import { buildTripNotice } from "@/features/notice/build";
import { subscribeNoticeActions, tripNotice, type NoticeAction } from "@/features/notice/tripNotice";
import { stopTime } from "@/features/event/itinerary";
import { buildLiveViews, roadStep } from "@/features/widgets/build";
import { refreshRestWidgets, tripWidgets } from "@/features/widgets/post";
import { WATCH_RADIUS_M, watchArrivedAlert } from "@/features/room/arrivalWatch";
import { haversineMeters } from "@/lib/geo";
import { serverNowMs, serverOffsetMs } from "@/lib/time";
import { modeRegistry } from "@/modes/registry";
import { arrivalRadiusM } from "@/modes/stop";
import { DEFAULT_ARRIVAL_RADIUS_M, type ClientSnapshot, type ModeStrategy } from "@/modes/types";
import { announce } from "@/services/announce";
import { ensureNotificationPermission } from "@/services/notifications";
import { sendEvt } from "@/services/realtime/roomChannel";
import { getAppConfig } from "@/lib/appConfig";
import { ensureRoutes } from "@/services/routing/routeManager";
import { setMySharing } from "@/services/location/setMySharing";
import { roomsRpc } from "@/services/rpc/rooms";
import { useMembersStore } from "@/stores/membersStore";
import { useRoomStore } from "@/stores/roomStore";
import { useRouteStore } from "@/stores/routeStore";
import { useSessionStore } from "@/stores/sessionStore";
import { useUiStore } from "@/stores/uiStore";
import { useWatchStore } from "@/stores/watchStore";

// The room's non-visual brain: local alerts, route reconciliation and
// self-reported arrival. It used to live in the room screen's effects, which
// tied it to that one screen being mounted; it now runs for as long as the
// room connection does (started/stopped by app/room/[id]/_layout.tsx), and is
// testable without rendering anything.
//
// Cadence matches the old effects: re-evaluate when room data changes (store
// subscriptions, coalesced to one pass per microtask) and on a slow 5s clock
// (alert sustain timing and route staleness are time-based).

const TICK_MS = 5_000;

/** Builds the strategy snapshot from the stores, or null before the room loads. */
export function snapshotFromStores(): ClientSnapshot | null {
  const { room, destRoom, destByMember } = useRoomStore.getState();
  if (!room) return null;
  return {
    room,
    members: useMembersStore.getState().members,
    destRoom,
    destByMember,
    routes: useRouteStore.getState().routes,
    units: useSessionStore.getState().units,
  };
}

function maybePrimeNotifications(): void {
  const session = useSessionStore.getState();
  if (session.primedNotifications) return;
  session.setPrimed("notifications");
  // Double-prompt: our sheet explains the value, the OS dialog follows only
  // on Continue. Either way the moment was already alert-worthy.
  void (async () => {
    const ok = await useUiStore.getState().requestConfirm({
      title: "Stay in the loop?",
      body: "Buds can notify you about arrivals and alerts even with the screen off.",
      confirmLabel: "Continue",
      cancelLabel: "Not now",
      destructive: false,
    });
    if (ok) void ensureNotificationPermission();
  })();
}

function deliver(alerts: LocalAlert[], myUserId: string): void {
  if (AppState.currentState === "active") {
    // Your own arrival gets the arrival card on screen, not a toast too.
    alerts = alerts.filter((a) => a.id !== `arrive:${myUserId}`);
    if (alerts.length === 0) return;
    // Foreground toasts always show; the first alert-worthy moment also
    // primes notifications (our sheet first, OS dialog second).
    maybePrimeNotifications();
  }
  for (const alert of alerts) announce(alert);
}

export interface RoomSessionOptions {
  /** Test seam: clock for alert/arrival timing. */
  now?: () => number;
}

/** Starts the controller; returns its stop function. Idempotent stops. */
export function startRoomSession(options: RoomSessionOptions = {}): () => void {
  const now = options.now ?? Date.now;
  const engine = createAlertEngine();
  let engineKey: string | null = null; // room id + mode: identity for alert state
  let arrival: ArrivalDetector | null = null;
  let arrivalRoomId: string | null = null;
  // "Tell me when they arrive": one detector per approved watch.
  const watchDetectors = new Map<string, ArrivalDetector>();
  // The furthest each person has been from their place: the road's start.
  const farthest = new Map<string, number>();
  let farthestKey: string | null = null;
  let scheduled = false;
  let stopped = false;

  const ensureArrivalDetector = (roomId: string) => {
    if (arrivalRoomId === roomId && arrival) return arrival;
    arrivalRoomId = roomId;
    const detector = createArrivalDetector({
      radiusM: () => {
        const r = useRoomStore.getState().room?.settings.arrival_radius_m;
        return Number.isFinite(r) && (r as number) > 0 ? (r as number) : DEFAULT_ARRIVAL_RADIUS_M;
      },
      onArrive: () => {
        // Confirm with the server before announcing: a transient failure
        // re-arms the detector so staying inside the radius retries after a
        // fresh sustain window. The 'arrived' broadcast only goes out on
        // confirmation.
        void (async () => {
          try {
            const res = await roomsRpc.markArrived(roomId);
            const userId = useSessionStore.getState().userId;
            if (res.ok) {
              if (userId) sendEvt({ k: "arrived", u: userId, t: serverNowMs() });
              // Share until I get home: you're there, so sharing stops now
              // (the server does the same from background fixes).
              const room = useRoomStore.getState().room;
              if (room?.id === roomId && room.settings.stop_on_arrival && room.host_id === userId) {
                void roomsRpc.endRoom(roomId);
              }
            } else {
              detector.reset();
            }
          } catch {
            detector.reset();
          }
        })();
      },
    });
    arrival = detector;
    return detector;
  };

  const evaluate = () => {
    if (stopped) return;
    const snap = snapshotFromStores();
    const myUserId = useSessionStore.getState().userId;
    if (!snap || !myUserId) return;
    const strategy = modeRegistry[snap.room.mode] ?? modeRegistry.solo;

    // Alert state belongs to one room + mode: switching either re-arms it.
    const key = `${snap.room.id}:${snap.room.mode}`;
    if (key !== engineKey) {
      engine.reset();
      engineKey = key;
    }
    const alerts = engine.evaluate(strategy.alertConditions(snap, myUserId), now());
    if (alerts.length > 0) deliver(alerts, myUserId);

    // Route reconciliation (staleness / deviation / moved destinations);
    // cheap early-outs when nothing is stale.
    void ensureRoutes(snap, strategy, myUserId);

    // Self-reported arrival: within radius, sustained.
    const detector = ensureArrivalDetector(snap.room.id);
    const myDest = strategy.effectiveDestinationFor(snap, myUserId);
    const me = snap.members[myUserId];
    if (myDest && myDest.kind !== "leader" && me?.pos && me.arrivedAt == null) {
      detector.update(haversineMeters(me.pos.lat, me.pos.lng, myDest.lat, myDest.lng), now());
    }

    evaluateWatches(snap, myUserId);

    // Where everyone is, in the sharing notification (docs/next-features.md §5).
    const t = now();
    const noticeDue = tripNotice.due(t);
    const widgetsDue = tripWidgets.due(t);
    if (!noticeDue && !widgetsDue) return;
    const insights = strategy.computeInsights(snap, myUserId);
    // Same distance as the room sheet's "I'm here".
    const nearDest =
      myDest != null &&
      myDest.kind !== "leader" &&
      me?.pos != null &&
      haversineMeters(me.pos.lat, me.pos.lng, myDest.lat, myDest.lng) <= Math.max(300, arrivalRadiusM(snap.room) * 3);
    const shared = { snap, strategy, insights, myUserId, nearDest, nowMs: t, formatTime: stopTime };
    if (noticeDue) {
      tripNotice.update(buildTripNotice({ ...shared, serverNowMs: t + serverOffsetMs() }), snap.room.id, t);
    }
    if (widgetsDue) {
      const views = buildLiveViews({ ...shared, progress: roadProgress(snap, strategy), photos: getAppConfig().photos.on });
      if (views) tripWidgets.live(views, t);
    }
  };

  // In a straight line: it only places a dot, and works before routes load.
  const roadProgress = (snap: ClientSnapshot, strategy: ModeStrategy): Record<string, number> => {
    const d = snap.destRoom;
    const key = `${snap.room.id}:${d?.lat},${d?.lng}`;
    if (key !== farthestKey) {
      // A new destination (or the event's next stop) starts a new road.
      farthest.clear();
      farthestKey = key;
    }
    const out: Record<string, number> = {};
    for (const m of Object.values(snap.members)) {
      const dest = strategy.effectiveDestinationFor(snap, m.userId);
      if (!dest || !m.pos) continue;
      const left = haversineMeters(m.pos.lat, m.pos.lng, dest.lat, dest.lng);
      const far = Math.max(left, farthest.get(m.userId) ?? 0);
      farthest.set(m.userId, far);
      out[m.userId] = roadStep(left, far);
    }
    return out;
  };

  // The notification's buttons. Either way the next pass posts the result,
  // so a failed call puts the old text (and the button) back.
  const onNoticeAction = (action: NoticeAction) => {
    const room = useRoomStore.getState().room;
    const me = useSessionStore.getState().userId;
    const live = me ? useMembersStore.getState().members[me] : undefined;
    if (!room || !live) return;
    void (async () => {
      try {
        if (action === "here") await roomsRpc.markArrived(room.id);
        else await setMySharing(room.id, !live.sharing);
      } catch {
        // Same as a refusal: the old text comes back below.
      }
      // The change arrives as a member broadcast; give it a moment.
      setTimeout(() => {
        tripNotice.invalidate();
        schedule();
      }, 1_000);
    })();
  };

  const evaluateWatches = (snap: ClientSnapshot, myUserId: string) => {
    const mine = useWatchStore.getState().mine;
    for (const id of watchDetectors.keys()) {
      if (!Object.values(mine).some((w) => w.id === id && w.status === "on")) watchDetectors.delete(id);
    }
    for (const w of Object.values(mine)) {
      if (w.status !== "on") continue;
      const target = snap.members[w.targetUserId];
      if (!target?.pos) continue;
      let detector = watchDetectors.get(w.id);
      if (!detector) {
        detector = createArrivalDetector({
          radiusM: () => WATCH_RADIUS_M,
          onArrive: () => {
            // One alert, then the watch is done.
            useWatchStore.getState().remove(w.targetUserId, w.id);
            watchDetectors.delete(w.id);
            deliver([watchArrivedAlert(w.id, w.place, target.name)], myUserId);
          },
        });
        watchDetectors.set(w.id, detector);
      }
      detector.update(haversineMeters(target.pos.lat, target.pos.lng, w.lat, w.lng), now());
    }
  };

  // Coalesce bursts (one tick touches several stores) into a single pass.
  const schedule = () => {
    if (scheduled || stopped) return;
    scheduled = true;
    queueMicrotask(() => {
      scheduled = false;
      evaluate();
    });
  };

  const unsubs = [
    useRoomStore.subscribe(schedule),
    useMembersStore.subscribe(schedule),
    useRouteStore.subscribe(schedule),
    useSessionStore.subscribe(schedule),
    useWatchStore.subscribe(schedule),
    subscribeNoticeActions(onNoticeAction),
  ];
  const timer = setInterval(evaluate, TICK_MS);
  schedule();

  return () => {
    if (stopped) return;
    stopped = true;
    clearInterval(timer);
    for (const unsub of unsubs) unsub();
    arrival = null;
    watchDetectors.clear();
    tripWidgets.endLive();
    void refreshRestWidgets();
  };
}
