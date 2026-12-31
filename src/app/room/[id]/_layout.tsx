import { Stack } from "expo-router/stack";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as Location from "expo-location";
import * as Linking from "expo-linking";
import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";

import { startLowBatteryWatch } from "@/features/room/lowBattery";
import { checkSharingGap, offerKeepRunning } from "@/features/room/sharingGapPrompt";
import { startRoomSession } from "@/features/room/session/roomSession";
import { clearActiveRoom, finishTrip } from "@/lib/activeRoom";
import { roomExitMessage } from "@/lib/roomExit";
import { flushTracks } from "@/lib/tripTrack";
import {
  startBackgroundUpdates,
  stopBackgroundUpdates,
} from "@/services/location/backgroundTask";
import { ensureForegroundLocation } from "@/services/location/permissions";
import {
  startForegroundPipeline,
  stopForegroundPipeline,
} from "@/services/location/pipeline";
import { disposePublisher } from "@/services/location/publisher";
import { forgetAway, markAway } from "@/services/location/sharingGap";
import { clearTripPack } from "@/services/map/offlinePacks";
import { ensureNotificationPermission } from "@/services/notifications";
import {
  connectRoomChannel,
  disconnectRoomChannel,
  recheckPhone,
} from "@/services/realtime/roomChannel";
import { stopSpeaking } from "@/services/voice";
import { resetRouteManager } from "@/services/routing/routeManager";
import { useMembersStore } from "@/stores/membersStore";
import { useRecentsStore } from "@/stores/recentsStore";
import { useRoomStore } from "@/stores/roomStore";
import { useSessionStore } from "@/stores/sessionStore";
import { showNotice, useUiStore } from "@/stores/uiStore";
import { useColors } from "@/theme";

// Location problems we've already explained, per room ("<id>:fg" etc.).
// The room reconnects often (network flaps, app switches); each reconnect
// re-runs the sharing setup, and re-asking every time is a nag loop.
const explained = new Set<string>();
const KEEP_RUNNING_ASK_MS = 20_000;
const HOME_MARK_WAIT_MS = 1_500;

/** True the first time `key` is seen while the app is on screen. */
function explainOnce(key: string): boolean {
  if (AppState.currentState !== "active" || explained.has(key)) return false;
  explained.add(key);
  return true;
}

// Owns the room channel and location pipeline lifecycle: connect on mount,
// tear down on unmount, exit gracefully when the room ends or we get kicked.
export default function RoomLayout() {
  const colors = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const exitReason = useRoomStore((s) => s.exitReason);
  const connection = useRoomStore((s) => s.connection);
  const myUserId = useSessionStore((s) => s.userId);
  const myRole = useMembersStore((s) =>
    myUserId ? s.members[myUserId]?.role : undefined,
  );
  const backgroundSharing = useSessionStore((s) => s.backgroundSharing);
  const pipelineRunning = useRef(false);
  // Bumped on return to the app while not sharing: granting location in
  // Settings starts sharing at once, without leaving and re-entering.
  const [retry, setRetry] = useState(0);
  // Bumped once the on-screen watcher is sharing: the screen-off service
  // starts from there.
  const [sharingReady, setSharingReady] = useState(0);
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active" && !pipelineRunning.current) setRetry((n) => n + 1);
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!id) return;
    if (typeof id !== "string") return;
    void connectRoomChannel(id).catch(() => {
      // connectRoomChannel maps its own failures to connection state; this
      // guards against any unexpected throw leaving an unhandled rejection.
    });
    // Alerts, routes and arrival run for the whole room stack (map, settings,
    // member detail), not just while the map screen is mounted.
    const stopSession = startRoomSession();
    const stopBatteryWatch = startLowBatteryWatch();
    return () => {
      stopSession();
      stopBatteryWatch();
      stopSpeaking();
      stopForegroundPipeline();
      void stopBackgroundUpdates().catch(() => {});
      pipelineRunning.current = false;
      disposePublisher();
      forgetAway();
      resetRouteManager();
      void clearTripPack();
      void disconnectRoomChannel().catch(() => {});
    };
  }, [id]);

  // Release the foreground GPS watcher if we're demoted to spectator
  // mid-session (otherwise it keeps running, draining battery, even though the
  // publisher no longer broadcasts).
  useEffect(() => {
    if (myRole && myRole !== "traveler" && pipelineRunning.current) {
      stopForegroundPipeline();
      pipelineRunning.current = false;
      void stopBackgroundUpdates();
    }
  }, [myRole]);

  // Start sharing once we're connected and confirmed as a traveler.
  useEffect(() => {
    if (!id || typeof id !== "string" || pipelineRunning.current) return;
    if (connection !== "connected" || myRole !== "traveler") return;
    pipelineRunning.current = true;
    void (async () => {
      try {
        const granted = await ensureForegroundLocation();
        if (!granted) {
          pipelineRunning.current = false;
          // Deny recovery: the banner names the breakage and offers the
          // one-tap Settings path instead of a dead end. Once per room.
          if (!explainOnce(`${id}:fg`)) return;
          void useUiStore
            .getState()
            .requestConfirm({
              title: "Location is off",
              body: "Without location access your buds can't see you on the map. You can still watch the trip.",
              confirmLabel: "Open Settings",
              cancelLabel: "Not now",
              destructive: false,
            })
            .then((open) => open && void Linking.openSettings());
          return;
        }
        // Device-wide location services off is a separate failure: permission
        // grants succeed, startLocationUpdates succeeds, the notification
        // shows — and zero fixes ever arrive. Gate it honestly up front.
        const servicesOn = await Location.hasServicesEnabledAsync();
        if (!servicesOn) {
          pipelineRunning.current = false;
          if (!explainOnce(`${id}:services`)) return;
          void useUiStore
            .getState()
            .requestConfirm({
              title: "Location services are off",
              body: "Turn on location on this device so your buds can see you on the map. You can still watch the trip.",
              confirmLabel: "Open Settings",
              cancelLabel: "Not now",
              destructive: false,
            })
            .then((open) => open && void Linking.openSettings());
          return;
        }
        await startForegroundPipeline(id);
        // Lets backgrounded arrival/separation alerts reach the user, and
        // shows the sharing notification on Android 13+.
        await ensureNotificationPermission();
        setSharingReady((n) => n + 1);
      } catch {
        // watchPosition / permission plumbing can reject on OEM skins or
        // revoked permissions — release the gate so a connection flap retries
        // instead of wedging the pipeline permanently on.
        pipelineRunning.current = false;
      }
    })();
  }, [id, connection, myRole, retry]);

  // The others' "Ready to go?" says when screen-off sharing is switched off.
  useEffect(() => recheckPhone(), [backgroundSharing]);

  // Screen-off sharing: the location service starts as soon as sharing does,
  // while Buds is on screen (Android only allows it from the open app), and
  // runs for the whole trip, so locking the phone or switching apps never
  // stops your buds seeing you. It feeds the same publisher as the on-screen
  // watcher, so there's no double-send. Re-tried each time the app comes
  // back if it couldn't start; stopped when the setting goes off or the room
  // closes (cleanup above).
  useEffect(() => {
    if (!id || myRole !== "traveler" || sharingReady === 0) return;
    if (!backgroundSharing) {
      forgetAway();
      void stopBackgroundUpdates();
      return;
    }
    const start = () =>
      void startBackgroundUpdates().catch(() => {
        // Can reject on OEM skins or a just-revoked permission: the on-screen
        // watcher still shares, and the next return to the app retries.
      });
    start();
    // Also catches a trip reopened after the phone closed Buds.
    if (AppState.currentState === "active") void checkSharingGap(id);
    const sub = AppState.addEventListener("change", (state) => {
      if (!pipelineRunning.current) return;
      if (state === "background") markAway(id);
      if (state !== "active") return;
      start();
      void checkSharingGap(id).then((asked) => {
        if (!asked) void offerKeepRunning();
      });
    });
    // Someone who joins and never leaves the map gets asked too, once the
    // permission questions and the invite are behind them.
    const offer = setTimeout(() => void offerKeepRunning(), KEEP_RUNNING_ASK_MS);
    return () => {
      clearTimeout(offer);
      sub.remove();
    };
  }, [id, myRole, backgroundSharing, sharingReady]);

  useEffect(() => {
    if (!exitReason) return;
    stopForegroundPipeline();
    void stopBackgroundUpdates();
    pipelineRunning.current = false;
    clearActiveRoom();
    const endedByMe = exitReason === "ended" && useRoomStore.getState().endingRoomId === id;
    const room = useRoomStore.getState().room;
    const exitMessage = () => {
      const host = room ? useMembersStore.getState().members[room.host_id] : undefined;
      const homeMs = host?.arrivedAt ? Date.parse(host.arrivedAt) : NaN;
      return roomExitMessage(
        exitReason,
        room,
        useSessionStore.getState().userId,
        host?.name ?? null,
        Number.isFinite(homeMs) ? homeMs : null,
      );
    };

    if (exitReason === "ended") {
      let left = false;
      void (async () => {
        // The server ends "until I get home" and marks the arrival together,
        // but the mark can reach us a moment after the end.
        const homeKnown = () => room == null || useMembersStore.getState().members[room.host_id]?.arrivedAt != null;
        if (room?.settings.stop_on_arrival && !homeKnown()) {
          await new Promise((resolve) => setTimeout(resolve, HOME_MARK_WAIT_MS));
        }
        // Walked away meanwhile: just note that it's over.
        if (left) return void finishTrip(id, Date.now(), {});
        const members = useMembersStore.getState().members;
        const msg = exitMessage();
        // The trip is over: land on its recap. Arrivals are read now, before
        // the channel teardown clears the members.
        const arrivals: Record<string, number> = {};
        for (const m of Object.values(members)) {
          const ms = m.arrivedAt ? Date.parse(m.arrivedAt) : NaN;
          if (Number.isFinite(ms)) arrivals[m.userId] = ms;
        }
        const title = endedByMe ? "Trip ended" : msg.title === "Trip over" ? "Trip over" : msg.title;
        const body = endedByMe ? "" : msg.title === "Trip over" ? "The host ended this trip." : msg.body;
        await Promise.all([finishTrip(id, Date.now(), arrivals), flushTracks()]);
        await useRecentsStore.getState().refresh();
        if (useRecentsStore.getState().recents?.some((r) => r.id === id)) {
          // Home first: back from the recap goes there, not to the create
          // screens this room was opened from.
          router.dismissTo("/");
          router.push({ pathname: "/trip/[id]", params: { id, endTitle: title, endBody: body } });
        } else {
          if (!endedByMe) void showNotice(msg.title, msg.body, { keepOnReset: true });
          router.dismissTo("/");
        }
      })();
      return () => {
        left = true;
      };
    }
    const msg = exitMessage();
    // Shown as you leave: it must outlast the room's UI reset.
    void showNotice(msg.title, msg.body, { keepOnReset: true });
    router.dismissTo("/");
  }, [exitReason, router, id]);

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.bg },
      }}
    />
  );
}
