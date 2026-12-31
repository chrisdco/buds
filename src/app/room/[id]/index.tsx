import type { CameraRef, MapRef } from "@maplibre/maplibre-react-native";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { useFocusEffect, useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BackHandler, Linking, Pressable, Share, Text, View, useWindowDimensions } from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { clearActiveRoom } from "@/lib/activeRoom";
import { expiryInfo } from "@/lib/expiry";
import { etaMessage } from "@/lib/etaMessage";
import { haversineMeters } from "@/lib/geo";
import { whatsappShareUrl } from "@/lib/invite";
import { openSms, positionText } from "@/lib/sms";
import { roomEmoji } from "@/lib/tripEmoji";
import { Button, LoadingView } from "@/components/ui";
import { colorForUser } from "@/constants/theme";
import { DestinationMarkers } from "@/features/map/DestinationMarkers";
import { hasLensChips, LENS_CHIPS_H, LensChips } from "@/features/map/LensChips";
import { MemberMarkers, showsVehicle } from "@/features/map/MemberMarkers";
import { SelfPuck, useLocationGranted } from "@/features/map/SelfPuck";
import { RoomMap } from "@/features/map/RoomMap";
import { buildRouteFeatures, buildRouteLabels, nearestIndex } from "@/features/map/routeFeatures";
import { PendingRoutes, type PendingRoute } from "@/features/map/PendingRoutes";
import { RouteLines } from "@/features/map/RouteLines";
import { GUIDANCE_BANNER_H, GuidanceBanner } from "@/features/guidance/GuidanceBanner";
import { GuidanceLine } from "@/features/guidance/GuidanceLine";
import { useGuidance, type GuidanceTarget } from "@/features/guidance/useGuidance";
import { ArrivalCard } from "@/features/room/ArrivalCard";
import { arrivalMoment } from "@/features/room/arrival";
import { ExpiryBanner } from "@/features/room/ExpiryBanner";
import { MemberActionSheet } from "@/features/room/MemberActionSheet";
import { MemberList } from "@/features/room/MemberList";
import { getAppConfig } from "@/lib/appConfig";
import { AdjustPin, BackCircle, RoomFabs } from "@/features/room/RoomOverlays";
import { BANNER_IN, BANNER_OUT } from "@/features/room/bannerMotion";
import { RoomSheet, sheetVisibleHeight, type SheetDetent } from "@/features/room/RoomSheet";
import {
  DestinationRow,
  ReadyRow,
  RoomFacts,
  SheetFooter,
  SheetHeader,
  primaryAction,
} from "@/features/room/RoomSheetContent";
import { useRoomScreenStyles } from "@/features/room/roomScreenStyles";
import { carGroups, carMarkerLabels, hiddenPassengerIds, myCar } from "@/features/event/cars";
import { useVariant } from "@/lib/variants";
import { canManageEvent, eventState, stopCountLabel } from "@/features/event/itinerary";
import { pauseForLeg } from "@/features/event/legPause";
import { canPauseForLeg, legPlan, legPlanLabel } from "@/features/event/schedule";
import { useLegReminder } from "@/features/event/useLegReminder";
import { PlanBar, RideBar, TripContext, type ContextChip } from "@/features/room/TripContext";
import { SosBanner } from "@/features/room/SosBanner";
import { Toasts } from "@/features/room/Toasts";
import { useDestinationPicker } from "@/features/room/useDestinationPicker";
import { readyList } from "@/features/room/ready";
import { useRoomCamera } from "@/features/room/useRoomCamera";
import { useRouteMap } from "@/features/map/useRouteMap";
import { useRideAlong } from "@/features/map/useRideAlong";
import { useRoomSos } from "@/features/room/useRoomSos";
import { useTripKeepAwake } from "@/features/room/keepAwake";
import { useRoomStatus } from "@/features/room/useRoomStatus";
import { StatusSheet } from "@/features/room/StatusSheet";
import { TalkBar } from "@/features/talk/TalkBar";
import { isHelpKind, statusLabel } from "@/features/room/statuses";
import { useWatchAsks } from "@/features/room/useWatchAsks";
import {
  assignTiers,
  effectiveLens,
  etaRangeLabel,
  lensLabel,
  legendCounts,
  lensesFor,
  stragglerRank,
  suggestStragglers,
  type Lens,
} from "@/modes/lenses";
import { modeRegistry } from "@/modes/registry";
import { lateUserIds } from "@/modes/routeSignals";
import { travelers } from "@/modes/shared";
import { arrivalRadiusM, canRegroup, isAtStop, parseStop, routeTargetFor, stopProgress } from "@/modes/stop";
import { DEFAULT_ARRIVAL_RADIUS_M, type CameraTarget, type ClientSnapshot } from "@/modes/types";
import { roomsRpc } from "@/services/rpc/rooms";
import { formatAgo, staleAge, useMembersStore } from "@/stores/membersStore";
import { useRoomStore } from "@/stores/roomStore";
import { useRouteStore } from "@/stores/routeStore";
import { useSessionStore } from "@/stores/sessionStore";
import { useUiStore, type NavTarget } from "@/stores/uiStore";
import type { DistanceUnit } from "@/lib/geo";
import type { MemberLive } from "@/types/contracts";

// The room map screen is a view: it derives what to render from the stores
// and wires gestures. Behavior lives elsewhere — alerts, routes and arrival in
// the room-session controller (features/room/session, run by the layout);
// camera, destination picking and SOS in the features/room hooks.

/** This long without a connection before offering a text message. */
const NO_SIGNAL_TEXT_MS = 60_000;
const NO_PENDING: PendingRoute[] = [];
// Arrival cards you've closed, by moment key. Module scope so leaving for
// settings and coming back doesn't bring them back.
const dismissedArrivals = new Set<string>();

export default function RoomScreen() {
  const styles = useRoomScreenStyles();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { height: H } = useWindowDimensions();
  const [detent, setDetent] = useState<SheetDetent>("half");
  const [peekH, setPeekH] = useState(160);
  const room = useRoomStore((s) => s.room);
  const myMemberId = useRoomStore((s) => s.myMemberId);
  const destRoom = useRoomStore((s) => s.destRoom);
  const destByMember = useRoomStore((s) => s.destByMember);
  const connection = useRoomStore((s) => s.connection);
  const connectionSince = useRoomStore((s) => s.connectionSince);
  const lastSentAtMs = useRoomStore((s) => s.lastSentAtMs);
  const membersMap = useMembersStore((s) => s.members);
  const routes = useRouteStore((s) => s.routes);
  const myUserId = useSessionStore((s) => s.userId);
  const units = useSessionStore((s) => s.units);

  const cameraRef = useRef<CameraRef | null>(null);
  const mapRef = useRef<MapRef | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const members = useMemo(() => Object.values(membersMap), [membersMap]);
  // Event cars (E3): a car shows once, as its driver, when the driver shares.
  const roomCars = room?.cars;
  // Keyed on the car fields only: positions tick every few seconds and
  // shouldn't rebuild the marker labels.
  const carKey = roomCars
    ? members.map((m) => `${m.userId}:${m.carId ?? ""}:${m.carRole ?? ""}:${m.sharing ? 1 : 0}:${m.role}`).join("|")
    : "";
  const cars = useMemo(
    () => carGroups({ cars: roomCars }, members),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [roomCars, carKey],
  );
  // Variants (docs/design-variants.md): one marker per car or everyone on
  // the map; riders grouped by car in the expanded sheet, or one list.
  const carsMap = useVariant("carsMap", myUserId);
  const carsSheet = useVariant("carsSheet", myUserId);
  const sheetGroups = useMemo(
    () =>
      carsSheet === "grouped" && cars.length > 0
        ? cars.map((c) => ({
            key: c.id,
            title: c.driver ? `${c.name} · ${c.driver.name} driving` : c.name,
            userIds: c.riders.map((m) => m.userId),
          }))
        : null,
    [cars, carsSheet],
  );
  const positioned = useMemo(() => {
    const hidden = carsMap === "perCar" ? hiddenPassengerIds(cars) : new Set<string>();
    return members.filter((m) => m.pos && !hidden.has(m.userId));
  }, [members, cars, carsMap]);
  const isHost = room != null && room.host_id === myUserId;
  const strategy = modeRegistry[room?.mode ?? "solo"];
  const me = myUserId ? membersMap[myUserId] : undefined;
  const isTraveler = me?.role === "traveler";

  // Data snapshot WITHOUT the clock: insights recompute only when room data
  // actually changes, never on the 5s presence tick (nowMs).
  const snap: ClientSnapshot | null = useMemo(
    () => (room ? { room, members: membersMap, destRoom, destByMember, routes, units } : null),
    [room, membersMap, destRoom, destByMember, routes, units],
  );
  const insights = useMemo(
    () =>
      snap && myUserId
        ? strategy.computeInsights(snap, myUserId)
        : { headline: null, perMember: {} },
    [snap, strategy, myUserId],
  );
  // Route view lens (docs/route-view.md section 5): who's emphasized.
  const lensChoice = useUiStore((s) => s.lens);
  const focusIds = useUiStore((s) => s.focusUserIds);
  const mode = room?.mode ?? "solo";
  // Remote kill switch (app_config routeView.lenses): off = no chips, the
  // plain Everyone view, the mode's own camera.
  const lensesOn = getAppConfig().routeView.lenses;
  const lenses = lensesOn ? lensesFor(mode) : [];
  const lens: Lens = lensesOn ? effectiveLens(mode, lensChoice) : "everyone";
  const travelerList = useMemo(() => (snap ? travelers(snap) : []), [snap]);
  const focusShowsMe = useSessionStore((s) => s.focusShowsMe);
  // Late or off route (amber casing; Own way's "Off route" lens ranks by
  // it). String-keyed so tiers and sources don't rebuild per position tick.
  const lateKey = useMemo(
    () => (snap ? [...lateUserIds(snap, insights)].sort().join("|") : ""),
    [snap, insights],
  );
  const tiers = useMemo(
    () =>
      assignTiers({
        people: travelerList.map((m) => ({
          userId: m.userId,
          etaS: insights.perMember[m.userId]?.etaS ?? null,
          arrived: m.arrivedAt != null,
        })),
        myUserId,
        lens,
        focusIds,
        focusShowsMe,
        stragglerRank: stragglerRank(mode),
        late: new Set(lateKey ? lateKey.split("|") : []),
      }),
    [travelerList, insights, myUserId, lens, focusIds, focusShowsMe, mode, lateKey],
  );
  // The route manager paces peers' refetches by these tiers.
  useEffect(() => {
    useRouteStore.getState().setTiers(tiers);
  }, [tiers]);
  // Progress trim: start each drawn route at the vertex nearest its person.
  // Keyed as a string so the sources only update when an index moves, not
  // on every position tick; hidden routes aren't drawn, so aren't scanned.
  const trimKey = useMemo(() => {
    const parts: string[] = [];
    for (const [uid, route] of Object.entries(routes)) {
      const p = membersMap[uid]?.pos;
      const t = tiers[uid];
      if (p && t && t !== "hidden" && route.coords.length > 2) {
        parts.push(`${uid}:${nearestIndex(route.coords, p.lng, p.lat)}`);
      }
    }
    return parts.join("|");
  }, [routes, membersMap, tiers]);
  const navigating = useUiStore((s) => s.nav != null);
  const { routeFeatures, routeLabels } = useMemo(() => {
    // Guidance draws your route itself; the group's lines stay.
    const shown =
      navigating && myUserId && routes[myUserId]
        ? Object.fromEntries(Object.entries(routes).filter(([uid]) => uid !== myUserId))
        : routes;
    const trimFrom: Record<string, number> = {};
    for (const part of trimKey ? trimKey.split("|") : []) {
      const [uid, idx] = part.split(":");
      trimFrom[uid] = Number(idx);
    }
    const etas: Record<string, number> = {};
    for (const [uid, r] of Object.entries(shown)) etas[uid] = r.durationS;
    return {
      routeFeatures: buildRouteFeatures({
        routes: shown,
        tiers,
        myUserId,
        colorFor: colorForUser,
        trimFrom,
        late: new Set(lateKey ? lateKey.split("|") : []),
      }),
      routeLabels: buildRouteLabels({ routes: shown, tiers, etaByUser: etas, colorFor: colorForUser, trimFrom }),
    };
  }, [routes, tiers, myUserId, trimKey, lateKey, navigating]);
  // Travelers heading somewhere whose road route hasn't arrived yet: drawn
  // as a "finding route" placeholder instead of an empty map.
  const pendingRoutes = useMemo<PendingRoute[]>(() => {
    if (!snap) return NO_PENDING;
    const out: PendingRoute[] = [];
    for (const m of travelers(snap)) {
      if (!m.pos || m.arrivedAt != null || routes[m.userId] || (tiers[m.userId] ?? "hidden") === "hidden") continue;
      const dest = routeTargetFor(strategy, snap, m.userId);
      if (dest) out.push({ userId: m.userId, from: [m.pos.lng, m.pos.lat], to: [dest.lng, dest.lat] });
    }
    return out.length ? out : NO_PENDING;
  }, [snap, routes, tiers, strategy]);
  // Any drawn route is a straight-line estimate: say so (9.2).
  const estimating = useMemo(
    () => Object.entries(routes).some(([uid, r]) => r.source === "straightline" && (tiers[uid] ?? "hidden") !== "hidden"),
    [routes, tiers],
  );
  // The lens frames the camera too (5.2): its primary + secondary people
  // and their routes. Everyone and Arrivals keep the mode's own framing.
  const lensTarget = useMemo<CameraTarget | null>(() => {
    if (!lensesOn || (lens !== "me" && lens !== "stragglers")) return null;
    const ids = Object.entries(tiers)
      .filter(([uid, t]) => (t === "primary" || t === "secondary") && membersMap[uid]?.pos)
      .map(([uid]) => uid)
      .sort();
    return ids.length > 0 ? { kind: "fitUsers", userIds: ids, withRoutes: true } : null;
  }, [lensesOn, lens, tiers, membersMap]);
  const pickLens = useCallback((l: Lens) => useUiStore.getState().pickLens(l), []);
  const toggleFocus = useCallback((userId: string) => {
    const ui = useUiStore.getState();
    ui.toggleFocusUserId(userId);
    ui.setCameraMode("auto");
  }, []);
  const openMemberActions = useCallback((userId: string) => {
    useUiStore.getState().setMemberActionsFor(userId);
  }, []);
  // Faces the view hides stay on the map, dimmed (4.1). Arrivals is about
  // everyone's timing, so nobody dims there.
  const dimmedIds = useMemo(() => {
    const out = new Set<string>();
    if (lens === "arrivals" && focusIds.length === 0) return out;
    for (const m of travelerList) {
      if (m.arrivedAt == null && tiers[m.userId] === "hidden") out.add(m.userId);
    }
    return out;
  }, [lens, focusIds, travelerList, tiers]);
  const recenterHint = useUiStore((s) => s.recenterHint);
  const [chipScrollKey, setChipScrollKey] = useState(0);

  const myDest = useMemo(
    () => (snap && myUserId ? strategy.effectiveDestinationFor(snap, myUserId) : null),
    [snap, strategy, myUserId],
  );
  // Where I'm heading right now: a regroup stop comes before the
  // destination (routes and Navigate); arrival still means the destination.
  const myTarget = useMemo(
    () => (snap && myUserId ? routeTargetFor(strategy, snap, myUserId) : null),
    [snap, strategy, myUserId],
  );
  // Uber-style trip progress + Life360-style manual check-in.
  const tripProgress = useMemo(() => {
    if (!snap) return null;
    const tv = travelers(snap);
    if (tv.length === 0) return null;
    return { arrived: tv.filter((m) => m.arrivedAt != null).length, total: tv.length };
  }, [snap]);

  // Slow clock for render-only time: presence labels, expiry countdown, SOS
  // freshness and auto-camera follow.
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 5_000);
    return () => clearInterval(timer);
  }, []);

  // Event rooms (E1): the itinerary, and whether I can run it (host or co-host).
  const roomKind = room?.kind;
  const itinerary = room?.itinerary;
  const stopIdx = room?.current_stop_idx;
  const event = useMemo(
    () => eventState({ kind: roomKind, itinerary, current_stop_idx: stopIdx }),
    [roomKind, itinerary, stopIdx],
  );
  const isManager = event != null && canManageEvent(room, myUserId, membersMap);
  const picker = useDestinationPicker({
    room,
    myUserId,
    myMemberId,
    membersMap,
    strategy,
    // In an event, co-hosts pick places too, and a pick becomes a stop.
    isHost: isHost || isManager,
    eventStops: event != null,
    cameraRef,
    mapRef,
    detent,
    setDetent,
  });
  const adjust = picker.adjust;
  const nav = useUiStore((s) => s.nav);
  const rideWith = useUiStore((s) => s.rideWith);
  const rider = rideWith ? membersMap[rideWith] : undefined;
  const manualCamera = useUiStore((s) => s.cameraMode !== "auto");
  // The chip row sits right above the sheet; the buttons and camera clear it.
  const chipsShown =
    detent !== "full" &&
    !adjust &&
    nav == null &&
    rideWith == null &&
    hasLensChips(lenses, focusIds.length > 0, recenterHint && manualCamera);
  const { cameraMode, focusUserIds, recenter: roomRecenter } = useRoomCamera({
    cameraRef,
    snap,
    strategy,
    myUserId,
    // Clear of the lens chips above the sheet, so they never sit on a face.
    padBottom: Math.round(sheetVisibleHeight(detent, H, peekH) + (chipsShown ? 40 + LENS_CHIPS_H : 40)),
    nowMs,
    // Guidance owns the camera while it runs.
    suspended: adjust != null || nav != null || rideWith != null,
    lensTarget,
  });

  // In-app navigation (the default "Navigate"): to your destination or to
  // a bud's live position. Targets are keyed on their numbers so a members
  // tick that doesn't move them doesn't re-run guidance.
  const navMember = nav?.kind === "member" ? membersMap[nav.userId] : undefined;
  const tLat = nav?.kind === "dest" ? myTarget?.lat : navMember?.pos?.lat;
  const tLng = nav?.kind === "dest" ? myTarget?.lng : navMember?.pos?.lng;
  const tLabel =
    nav?.kind === "dest"
      ? myTarget && myTarget.kind !== "leader"
        ? (myTarget.label ?? "your destination")
        : "the leader"
      : (navMember?.name ?? "");
  const navTarget = useMemo<GuidanceTarget | null>(
    () => (tLat != null && tLng != null ? { lat: tLat, lng: tLng, label: tLabel } : null),
    [tLat, tLng, tLabel],
  );
  const meLat = me?.pos?.lat;
  const meLng = me?.pos?.lng;
  const mePos = useMemo(() => (meLat != null && meLng != null ? { lat: meLat, lng: meLng } : null), [meLat, meLng]);
  // Target gone (bud left, destination cleared): stop guiding.
  useEffect(() => {
    if (nav && !navTarget) useUiStore.getState().setNav(null);
  }, [nav, navTarget]);
  const guidanceTop = insets.top + 8;
  const locationGranted = useLocationGranted();
  // Another page on top: no reason to animate the map under it.
  const mapFocused = useIsFocused();
  const guide = useGuidance({
    cameraRef,
    nav,
    target: navTarget,
    me: mePos,
    // Picking a destination owns the camera (the pin is the map center).
    cameraMode: adjust ? "manual" : cameraMode,
    padTop: guidanceTop + GUIDANCE_BANNER_H + 120,
    padBottom: Math.round(sheetVisibleHeight(detent, H, peekH) + 24),
  });
  useRideAlong({
    cameraRef,
    member: rider,
    cameraMode: adjust ? "manual" : cameraMode,
    padTop: guidanceTop + 200,
    padBottom: Math.round(sheetVisibleHeight(detent, H, peekH) + 24),
  });
  const recenter = useCallback(() => {
    if (nav || rideWith) useUiStore.getState().setCameraMode("auto");
    else roomRecenter();
  }, [nav, rideWith, roomRecenter]);
  const startNav = useCallback((target: NavTarget) => {
    useUiStore.getState().setNav(target);
    setDetent("peek");
  }, []);
  const navToMember = useCallback(
    (userId: string) => {
      if (userId !== myUserId) startNav({ kind: "member", userId });
    },
    [startNav, myUserId],
  );
  // People as vehicles (docs/car-view.md): then you're one too, instead of
  // the phone's own blue dot. Paused or on foot, the dot is the better you.
  // Riding along is always behind a vehicle, never behind a round face.
  const vehicles = useVariant("mapPeople", myUserId) === "vehicles" || rideWith != null;
  const drawMe = !locationGranted || (vehicles && me != null && me.sharing && me.pos != null && showsVehicle(me));
  // Following a leader, my own line only reaches them: save theirs, the whole way.
  const wholeWay = myDest?.kind === "leader" ? room?.leader_id : myUserId;
  const routeMap = useRouteMap(room?.id, wholeWay ? routes[wholeWay] : undefined);
  const sos = useRoomSos({ roomId: room?.id, myUserId, isTraveler, membersMap, nowMs });
  const quick = useRoomStatus({ roomId: room?.id, myUserId, isTraveler, membersMap, nowMs });
  const [statusOpen, setStatusOpen] = useState(false);
  useTripKeepAwake(room != null && isTraveler && me?.arrivedAt == null);
  // Statuses on the map faces, keyed on their labels so a members tick that
  // doesn't change one doesn't rebuild every marker.
  const statusKey = Object.entries(quick.byUser)
    .map(([uid, st]) => `${uid}:${st.k}:${st.mins ?? ""}:${st.text ?? ""}`)
    .sort()
    .join("|");
  const markerStatuses = useMemo(() => {
    const out: Record<string, { label: string; help: boolean }> = {};
    // The car's name and head count on its driver; a status wins the slot.
    if (carsMap === "perCar") {
      for (const [uid, label] of Object.entries(carMarkerLabels(cars))) out[uid] = { label, help: false };
    }
    for (const [uid, st] of Object.entries(quick.byUser)) out[uid] = { label: statusLabel(st), help: isHelpKind(st.k) };
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusKey, cars, carsMap]);

  const canCheckIn =
    room != null &&
    myDest != null &&
    myDest.kind !== "leader" &&
    me != null &&
    me.role === "traveler" &&
    me.arrivedAt == null;
  const checkIn = useCallback(() => {
    if (!room) return;
    // Idempotent server-side; the auto detector keeps trying regardless, so
    // a transient failure only needs a quiet toast, not a retry loop.
    void roomsRpc.markArrived(room.id).then((r) => {
      if (!r.ok) {
        useUiStore.getState().pushAlerts([
          {
            id: "checkin-err",
            severity: "warn",
            title: "Couldn't check in — still trying automatically",
          },
        ]);
      }
    });
  }, [room]);

  const copyCode = useCallback(async () => {
    if (!room) return;
    await Clipboard.setStringAsync(room.code);
    setCopied(true);
    if (copiedTimer.current) clearTimeout(copiedTimer.current);
    copiedTimer.current = setTimeout(() => setCopied(false), 1500);
  }, [room]);
  useEffect(
    () => () => {
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
    },
    [],
  );

  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(() => new Set(dismissedArrivals));
  const moment = useMemo(
    () =>
      snap && room
        ? arrivalMoment({
            roomId: room.id,
            travelers: travelers(snap),
            myUserId,
            nowMs,
            dismissed,
          })
        : null,
    [snap, room, myUserId, nowMs, dismissed],
  );
  const dismissArrival = useCallback(() => {
    if (!moment) return;
    dismissedArrivals.add(moment.key);
    setDismissed(new Set(dismissedArrivals));
  }, [moment]);

  const endTrip = () => {
    void (async () => {
      const ok = await useUiStore.getState().requestConfirm({
        title: "End trip for everyone?",
        body: "Everyone stops sharing their location and the trip closes.",
        confirmLabel: "End trip",
        destructive: false,
      });
      if (!ok || !room) return;
      useRoomStore.getState().setEnding(room.id);
      const r = await roomsRpc.endRoom(room.id);
      if (!r.ok) {
        useRoomStore.getState().setEnding(null);
        useUiStore.getState().pushAlerts([
          {
            id: `end-failed:${Date.now()}`,
            severity: "warn",
            title: "Couldn't end the trip",
            body: "Check your connection and try again.",
          },
        ]);
      }
    })();
  };

  const leave = () => {
    void (async () => {
      const ok = await useUiStore.getState().requestConfirm({
        title: "Leave trip?",
        body: "Your buds will see you go offline.",
        confirmLabel: "Leave",
        destructive: true,
      });
      if (!ok || !room) return;
      void roomsRpc.leaveRoom(room.id);
      clearActiveRoom();
      router.dismissTo("/");
    })();
  };

  // The phone's back button: Home, still on the trip (its Rejoin row is
  // there), never the search this trip was started from. While moving the
  // destination pin it cancels that instead.
  const adjusting = adjust != null;
  const cancelAdjust = useRef(picker.cancel);
  useEffect(() => {
    cancelAdjust.current = picker.cancel;
  });
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        if (adjusting) cancelAdjust.current();
        else router.dismissTo("/");
        return true;
      });
      return () => sub.remove();
    }, [router, adjusting]),
  );

  const onSelectMember = useCallback(
    (userId: string) => {
      if (room) router.push(`/room/${room.id}/member/${userId}`);
    },
    [room, router],
  );
  const onInvite = useCallback(() => {
    if (room) router.push(`/room/${room.id}/invite`);
  }, [room, router]);
  // Fresh from create: open the invite once the room has loaded, so the host
  // shares it while still holding the phone. A note that's used up, not a
  // route param, so coming back to the map can't reopen it.
  const { id: routeId } = useLocalSearchParams<{ id: string }>();
  useWatchAsks();
  useEffect(() => {
    // The store can still hold the last room for a moment: wait for this one.
    if (!room || room.id !== routeId || useUiStore.getState().freshRoom !== room.id) return;
    useUiStore.getState().setFreshRoom(null);
    router.push(`/room/${room.id}/invite`);
  }, [room, routeId, router]);
  const onSettings = useCallback(() => {
    if (room) router.push(`/room/${room.id}/settings`);
  }, [room, router]);
  const onSearchDest = () => {
    if (!room || !myUserId) return;
    if (me?.role === "spectator") {
      useUiStore.getState().pushAlerts([
        { id: "dest-spectator", severity: "info", title: "Spectators just watch" },
      ]);
      return;
    }
    router.push(`/room/${room.id}/dest-search`);
  };
  const onNavigateToDest = useCallback(() => {
    if (myTarget) startNav({ kind: "dest" });
  }, [myTarget, startNav]);

  // Regroup stop (docs/next-features.md §2): banner for everyone, Continue
  // for the host or Convoy leader. "At the stop" is worked out here, like
  // arrival, and nothing is stored.
  // Parsed once per room change: the memoized map markers take it as a prop.
  const rawStop = room?.stop;
  const stop = useMemo(() => parseStop(rawStop), [rawStop]);
  const stopRadiusM = arrivalRadiusM(room);
  const stopInfo = stop ? stopProgress(travelerList, stop, stopRadiusM) : null;
  const meAtStop = stop != null && me != null && isAtStop(me, stop, stopRadiusM);
  const mayRegroup = canRegroup(room, myUserId) || isManager;
  // Schedule (E2): leave-by for the leg ahead, its reminder, and pausing
  // sharing while waiting at a stop. Minute steps: no churn per tick.
  const minute = Math.floor(nowMs / 60_000);
  const myEtaS = myUserId ? (routes[myUserId]?.durationS ?? null) : null;
  const myArrived = me?.arrivedAt != null;
  const plan = useMemo(
    () =>
      event && isTraveler
        ? legPlan({ event, arrived: myArrived, routeEtaS: myEtaS, me: me?.pos ?? null, nowMs: minute * 60_000 })
        : null,
    // me.pos changes per tick; a minute's movement doesn't move leave-by.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [event, isTraveler, myArrived, myEtaS, minute],
  );
  useLegReminder(room?.id, plan, minute * 60_000);
  const offerPause =
    event != null &&
    room != null &&
    canPauseForLeg({ event, arrived: myArrived, sharing: me?.sharing === true, plan, nowMs: minute * 60_000 });
  const openItinerary = useCallback(() => {
    if (room) router.push(`/room/${room.id}/itinerary`);
  }, [room, router]);
  const nextStop = useCallback(() => {
    if (!room || !event?.next) return;
    const { idx, next } = event;
    void (async () => {
      const ok = await useUiStore.getState().requestConfirm({
        title: `Move on to ${next.label}?`,
        body: "Everyone's route switches to the next stop.",
        confirmLabel: "Next stop",
        destructive: false,
      });
      if (!ok) return;
      const r = await roomsRpc.nextEventStop(room.id, idx);
      if (r.ok) void Haptics.selectionAsync().catch(() => {});
      if (!r.ok && r.error !== "stale") {
        useUiStore.getState().pushAlerts([{ id: "event-next-err", severity: "warn", title: "Couldn't move on" }]);
      }
    })();
  }, [room, event]);
  const continueTrip = useCallback(() => {
    if (!room) return;
    void roomsRpc.clearStop(room.id).then((r) => {
      if (!r.ok) useUiStore.getState().pushAlerts([{ id: "stop-err", severity: "warn", title: "Couldn't continue" }]);
    });
  }, [room]);

  // Trip context (design option B): what the group is doing now, in the
  // sheet's peek, with quiet secondary chips. The pinned button carries the
  // main action; only the event's plan pill floats over the map.
  const tripContext = (() => {
    const chips: ContextChip[] = [];
    const count = meAtStop
      ? "You're here"
      : stopInfo && stopInfo.total > 1
        ? stopInfo.here.length >= stopInfo.total
          ? "Everyone's here"
          : `${stopInfo.here.length} of ${stopInfo.total} there`
        : null;
    if (stop && !meAtStop && isTraveler && me?.arrivedAt == null && !guide.active) {
      chips.push({ label: "Navigate", testID: "context-navigate", onPress: onNavigateToDest });
    }
    if (event && room && (cars.length > 0 || isManager)) {
      const car = myCar(cars, myUserId);
      chips.push({
        label: car ? `Your car: ${car.name}` : cars.length > 0 ? "Pick a car" : "Cars",
        testID: "context-cars",
        onPress: () => router.push(`/room/${room.id}/cars`),
      });
    }
    if (offerPause && room && event) {
      chips.push({ label: "Pause sharing", testID: "context-pause", onPress: () => pauseForLeg(room.id, event.idx) });
    }
    if (event?.current) {
      const then = event.next ? `then ${event.next.label}` : "last stop";
      return {
        // The bar on the map already says which stop this is (one name, one
        // place); while navigating it's hidden, so the sheet says it.
        kicker: stop
          ? [`Regroup at ${stop.label}`, count].filter(Boolean).join(" · ")
          : guide.active
            ? stopCountLabel(event)
            : null,
        title: plan ? legPlanLabel(plan) : event.current.label,
        // Arrived: the plan already looks ahead to the next stop, so name
        // just that one (not "then" that same stop again).
        sub: plan
          ? plan.stop === event.current
            ? guide.active
              ? `${plan.stop.label} · ${then}`
              : event.next
                ? `Then ${event.next.label}`
                : "Last stop of the day"
            : `Next: ${plan.stop.label}`
          : event.next
            ? `Then ${event.next.label}`
            : "Last stop of the day",
        chips,
      };
    }
    if (stop) {
      return { kicker: null, title: `Regroup at ${stop.label}`, sub: count ?? "Everyone heads here first", chips };
    }
    return null;
  })();
  // The sheet's one pinned action follows the day: clear a regroup stop,
  // then move the event on once everyone's at the stop.
  const allHere = tripProgress != null && tripProgress.total > 0 && tripProgress.arrived === tripProgress.total;
  const pinnedOverride =
    stop && mayRegroup
      ? {
          label: `Continue to ${event?.current?.label ?? "the destination"}`,
          testID: "room-cta-continue",
          onPress: continueTrip,
        }
      : event?.next && isManager && allHere
        ? { label: `Next stop: ${event.next.label}`, testID: "room-cta-next-stop", onPress: nextStop }
        : null;

  // A minute without internet: a plain text message may still get out.
  const canText =
    isTraveler && me?.pos != null && connection === "reconnecting" && nowMs - connectionSince >= NO_SIGNAL_TEXT_MS;
  const textPosition = () => {
    if (!me?.pos) return;
    void openSms(positionText({ name: me.name, lat: me.pos.lat, lng: me.pos.lng, atMs: me.pos.atMs })).then((ok) => {
      if (!ok) useUiStore.getState().pushAlerts([{ id: "no-sms", severity: "info", title: "This phone can't send texts" }]);
    });
  };
  // Before anyone has arrived, and only while something can still be fixed.
  const readiness = readyList(members, nowMs, { connected: connection === "connected", myUserId });
  const readyCount = readiness.filter(({ r }) => r.level === "ok").length;
  const showReady =
    connection === "connected" && isTraveler && readiness.length > 1 && readyCount < readiness.length && (tripProgress?.arrived ?? 0) === 0;
  const onReady = () => {
    if (room) router.push(`/room/${room.id}/ready`);
  };
  const etaText = snap ? etaMessage(snap, strategy, nowMs) : null;
  const sendEtas = () => {
    if (!etaText) return;
    void Linking.openURL(whatsappShareUrl(etaText)).catch(() => Share.share({ message: etaText }).catch(() => {}));
  };

  const showConnBanner = connection !== "connected";
  const expiry = expiryInfo(room?.expires_at ?? null, nowMs);
  const expiryLabel = expiry && !expiry.expired ? expiry.label : null;
  const focusLabel =
    focusUserIds.length === 0
      ? null
      : focusUserIds.length === 1
        ? (membersMap[focusUserIds[0]]?.name ?? "1 person")
        : `${focusUserIds.length} people`;
  const focusing = focusUserIds.length > 0;
  const { shown: shownCount, total: travelerTotal } = legendCounts(tiers, travelerList.length);
  // One line in the sheet header says what the map is showing (5.2); big
  // groups in Everyone also get the spread of ETAs (5.3).
  const legend = (() => {
    if (!lensesOn || travelerTotal < 2) return null;
    if (lens === "arrivals" && !focusing) return "Arrival order in the list";
    const name = focusing ? "Focus" : lensLabel(lens, mode);
    if (!focusing && lens === "stragglers" && stragglerRank(mode) === "late" && shownCount === 0) {
      return "Everyone's on route · Off route";
    }
    const range =
      lens === "everyone" && !focusing && travelerTotal >= 8
        ? etaRangeLabel(travelerList.filter((m) => m.arrivedAt == null).map((m) => insights.perMember[m.userId]?.etaS))
        : null;
    return [`Showing ${shownCount} of ${travelerTotal}`, name, range ? `ETAs ${range}` : null]
      .filter(Boolean)
      .join(" · ");
  })();
  const onLegend = () => {
    if (detent === "full") setDetent("half");
    setChipScrollKey((k) => k + 1);
  };
  const suggest =
    lenses.includes("stragglers") && stragglerRank(mode) === "eta" && suggestStragglers(travelerTotal, lens, focusing)
      ? "stragglers"
      : null;
  // "You" chip while focusing: only when you have a route to show.
  const meInFocus =
    focusing && isTraveler && myUserId && !focusUserIds.includes(myUserId) && routes[myUserId] && me?.arrivedAt == null
      ? { on: focusShowsMe, onToggle: () => useSessionStore.getState().setFocusShowsMe(!focusShowsMe) }
      : null;

  // Who may set the destination under this mode (the sheet hides the search
  // row otherwise — Uber hides what you can't do).
  const policy = strategy.destinationPolicy;
  const canSetDest =
    isTraveler &&
    (policy === "room" ? isHost : policy !== "leader-position" || room?.leader_id === myUserId);
  const destLabel =
    policy === "room" ? (destRoom?.label ?? null) : myDest && myDest.kind !== "leader" ? myDest.label : null;

  // "I'm here" takes over the CTA once you're close to where you're going.
  const radiusM = room?.settings.arrival_radius_m ?? DEFAULT_ARRIVAL_RADIUS_M;
  const nearDest =
    myDest != null && me?.pos != null
      ? haversineMeters(me.pos.lat, me.pos.lng, myDest.lat, myDest.lng) <= Math.max(300, radiusM * 3)
      : false;
  const action = adjust
    ? null
    : primaryAction({
        isTraveler,
        hasDest: myDest != null,
        canSetDest,
        canCheckIn,
        nearDest,
        arrived: me?.role === "traveler" && me.arrivedAt != null,
        allArrived: tripProgress != null && tripProgress.total > 0 && tripProgress.arrived === tripProgress.total,
        isHost,
      });
  const runAction = () => {
    if (action === "checkin") checkIn();
    else if (action === "navigate") onNavigateToDest();
    else if (action === "setDest") onSearchDest();
    else if (action === "invite") onInvite();
    else if (action === "endTrip") endTrip();
    else if (action === "leave") leave();
  };

  const travelerCount = tripProgress?.total ?? 0;
  const spectatorCount = members.filter((m) => m.role === "spectator").length;
  const status = insights.headline;
  // Share until I get home: the 12 h safety expiry isn't the plan, home is.
  const endsLabel = room?.settings.stop_on_arrival ? "Until home" : expiryLabel;
  // Events run on the meet-up mode; name them as what people created.
  const kindLabel = event ? "Event" : strategy.label;
  const meta = [kindLabel, endsLabel, `${members.length} on this trip`].filter(Boolean).join(" · ");
  const etaByUser = useMemo(() => {
    const out: Record<string, number> = {};
    // ETA chips ride on emphasized faces only (and on everyone in the
    // Arrivals lens, which is about who gets there when).
    const showAll = lens === "arrivals" && focusIds.length === 0;
    for (const [uid, i] of Object.entries(insights.perMember)) {
      const t = tiers[uid];
      const emphasized = t === "primary" || t === "secondary";
      if (i.etaS != null && i.arrivedRank == null && (showAll || emphasized)) out[uid] = i.etaS;
    }
    return out;
  }, [insights, tiers, lens, focusIds]);

  // Top stack, Uber-minimal: back circle on its own row, then banners,
  // then the adjust card, then toasts — each starts below the last.
  let y = guide.active ? guidanceTop + GUIDANCE_BANNER_H + 8 : insets.top + 68;
  const connTop = y;
  if (showConnBanner) y += 40;
  const estimateTop = y;
  // One bar beside the back circle carries an event's stop, so nothing
  // stacks over the pins (docs/design.md "Map top").
  const showPlanBar = event?.current != null && !guide.active && !rider;
  // The plan bar says "estimated routes" itself.
  const showEstimate = estimating && !showConnBanner && !showPlanBar;
  if (showEstimate) y += 40;
  const sosTop = y;
  y += sos.items.length * 44;
  const waitingTop = y;
  const showWaiting = room != null && positioned.length === 0 && connection === "connected";
  if (showWaiting) y += 36;
  const adjustTop = y;
  if (adjust) y += 124;
  const arrivalTop = y;
  // The card's action: once the whole trip is done, the host ends it for
  // everyone and members just leave. Alone in the room, nobody has joined
  // yet, so it offers the invite instead (End trip stays in the sheet).
  const tripDone = moment?.kind === "all";
  const aloneHere = moment?.kind === "self" && moment.total === 1;
  const arrivalViewer = isHost ? "host" : isTraveler ? "traveler" : "watcher";
  const wrapUp = aloneHere
    ? { label: "Invite", onPress: onInvite }
    : !tripDone
      ? null
      : event?.next
        ? // The day goes on: the sheet's pinned Next stop carries it.
          null
      : arrivalViewer === "host"
        ? { label: "End trip", onPress: endTrip }
        : arrivalViewer === "traveler"
          ? { label: "Leave trip", onPress: leave }
          : null;
  const showArrival = moment != null && !adjust;
  // Never while anyone is still driving: only once the whole group is in.
  const albumId = tripDone && arrivalViewer !== "watcher" && getAppConfig().photos.on ? room?.id : undefined;
  const onAddPhotos = albumId ? () => router.push({ pathname: "/album/[id]", params: { id: albumId } }) : null;
  if (showArrival) y += wrapUp || onAddPhotos ? 148 : 80;
  const toastTop = y;

  const visibleSheet = sheetVisibleHeight(detent, H, peekH);
  const fabBottom = visibleSheet + 12;
  const showTalk = isTraveler && members.length > 1 && getAppConfig().talk.on;
  const controlsBottom = chipsShown ? fabBottom + LENS_CHIPS_H : fabBottom;
  // How many round buttons fit. Under the arrival card it's counted; else a
  // short screen gives up re-center while the map is centered anyway.
  const fabRoom = (top: number) => Math.floor((H - controlsBottom - top) / 60);
  const fabSlots = showArrival ? fabRoom(y) : cameraMode === "auto" ? fabRoom(insets.top + 68 + 48) : 4;

  return (
    <View style={styles.container}>
      <RoomMap
        cameraRef={cameraRef}
        mapRef={mapRef}
        onLongPress={picker.onLongPress}
        onUserPan={() => useUiStore.getState().markUserPan()}
        onRegionChange={picker.onRegionChange}
        ornamentPosition={{ top: insets.top + 12, right: 12 }}
      >
        <PendingRoutes pending={pendingRoutes} />
        <RouteLines features={routeFeatures} labels={routeLabels} />
        {guide.active && <GuidanceLine route={guide.route} from={mePos} />}
        <DestinationMarkers
          destRoom={destRoom}
          destByMember={destByMember}
          members={membersMap}
          stop={stop}
          roomLabel={event?.current ? "none" : myArrived ? "here" : "heading"}
        />
        {locationGranted && !drawMe && <SelfPuck navigating={guide.active} />}
        <MemberMarkers
          members={positioned}
          hideSelf={!drawMe}
          vehicles={vehicles}
          still={!mapFocused}
          nowMs={nowMs}
          myUserId={myUserId}
          selectedIds={focusUserIds}
          etaByUser={etaByUser}
          statusByUser={markerStatuses}
          dimmedIds={dimmedIds}
          onToggleFocus={toggleFocus}
          onLongPressMember={openMemberActions}
        />
      </RoomMap>

      {/* First paint before the snapshot: honest loading state, not a world map. */}
      {!room && (
        <View style={styles.loadingOverlay}>
          <LoadingView label="Loading trip…" />
        </View>
      )}

      {guide.active && navTarget ? (
        <GuidanceBanner
          top={guidanceTop}
          targetLabel={navTarget.label}
          g={guide.guidance}
          estimate={guide.route?.source === "straightline"}
          units={units}
          nowMs={nowMs}
          onMaps={guide.openInMaps}
          onEnd={guide.end}
        />
      ) : (
        <BackCircle top={insets.top + 8} onPress={leave} />
      )}

      {showConnBanner && (
        <Animated.View entering={BANNER_IN} exiting={BANNER_OUT} style={[styles.connBanner, { top: connTop }]}>
          <Pressable
            disabled={!canText}
            hitSlop={10}
            accessibilityRole={canText ? "button" : undefined}
            accessibilityHint={canText ? "Opens a text message with where you are" : undefined}
            testID="conn-banner"
            onPress={textPosition}
          >
            <Text style={styles.connBannerText}>
              {connBannerText(connection, connectionSince, lastSentAtMs, nowMs)}
              {canText ? " · Text where I am" : ""}
            </Text>
          </Pressable>
        </Animated.View>
      )}

      {showEstimate && (
        <Animated.View entering={BANNER_IN} exiting={BANNER_OUT} style={[styles.waitingPill, { top: estimateTop }]} testID="routes-estimate-banner">
          <Text style={styles.waitingText}>Estimated routes</Text>
        </Animated.View>
      )}

      {sos.items.length > 0 && (
        <SosBanner
          items={sos.items}
          nowMs={sos.sosNowMs}
          top={sosTop}
          onNavigate={navToMember}
        />
      )}

      {rider && !guide.active && (
        <RideBar
          top={insets.top + 8}
          kicker={rider.userId === myUserId ? "Drive view" : "Riding along with"}
          label={rideLabel(rider, myUserId, units, nowMs)}
          onEnd={() => useUiStore.getState().setRideWith(null)}
        />
      )}

      {showPlanBar && event?.current && (
        <PlanBar
          top={insets.top + 8}
          kicker={[
            myArrived ? `You're here · ${stopCountLabel(event).toLowerCase()}` : stopCountLabel(event),
            estimating ? "estimated routes" : null,
          ]
            .filter(Boolean)
            .join(" · ")}
          label={event.current.label}
          onPress={openItinerary}
        />
      )}

      {/* Connected but nobody has shared a position yet. */}
      {showWaiting && (
        <Animated.View entering={BANNER_IN} exiting={BANNER_OUT} style={[styles.waitingPill, { top: waitingTop }]}>
          <Text style={styles.waitingText}>Waiting for locations…</Text>
        </Animated.View>
      )}

      {adjust && (
        <AdjustPin
          top={adjustTop}
          adjust={adjust}
          onCancel={picker.cancel}
          onConfirm={picker.confirm}
          onRegroup={mayRegroup ? picker.regroup : null}
          confirmLabel={event ? "Add to itinerary" : undefined}
        />
      )}

      {showArrival && moment && (
        <ArrivalCard moment={moment} viewer={arrivalViewer} top={arrivalTop} wrapUp={wrapUp} onAddPhotos={onAddPhotos} onDismiss={dismissArrival} />
      )}

      <Toasts topOffset={toastTop} />

      {detent !== "full" && (
        <RoomFabs
          bottom={controlsBottom}
          autoCamera={cameraMode === "auto"}
          onRecenter={recenter}
          sos={isTraveler ? { active: sos.mySosActive, onPress: sos.mySosActive ? sos.cancel : sos.send } : null}
          status={isTraveler ? { label: quick.mine ? statusLabel(quick.mine) : null, onPress: () => setStatusOpen(true) } : null}
          talk={showTalk}
          slots={fabSlots}
        />
      )}
      {detent !== "full" && <TalkBar bottom={controlsBottom} />}

      {chipsShown && (
        <LensChips
          bottom={fabBottom}
          lenses={lenses}
          lens={lens}
          onLens={pickLens}
          count={travelerTotal >= 2 && lens !== "arrivals" ? shownCount : null}
          suggest={suggest}
          focusLabel={focusLabel}
          onClearFocus={() => useUiStore.getState().setFocusUserIds([])}
          recenter={recenterHint && cameraMode !== "auto" ? recenter : null}
          scrollToStartKey={chipScrollKey}
          labelFor={(l) => lensLabel(l, mode)}
          meInFocus={meInFocus}
        />
      )}

      <StatusSheet
        open={statusOpen}
        mode={room?.mode}
        mine={quick.mine}
        onPick={quick.set}
        onClear={quick.clear}
        onClose={() => setStatusOpen(false)}
      />

      <MemberActionSheet
        myUserId={myUserId}
        onNavigate={navToMember}
        onDetails={onSelectMember}
      />

      {/* Uber "Choose a trip" sheet: title + status, destination, the member
      list (ETA right), and one pinned CTA that follows the trip's state. */}
      <RoomSheet
        detent={detent}
        onDetentChange={setDetent}
        onPeekHeight={setPeekH}
        renderHeader={() => (
          <>
            {tripContext && <TripContext {...tripContext} />}
            <SheetHeader
              title={room ? [roomEmoji(room.settings), room.name].filter(Boolean).join(" ") : "…"}
              status={status}
              meta={room ? meta : ""}
              progress={tripProgress && tripProgress.total > 1 ? tripProgress : null}
              legend={legend}
              onLegend={onLegend}
              onInvite={onInvite}
              onSettings={onSettings}
            />
          </>
        )}
        renderBody={(d) => (
          <>
            <ExpiryBanner expiresAt={room?.expires_at ?? null} nowMs={nowMs} />
            <DestinationRow label={destLabel} canSet={canSetDest} onSearch={onSearchDest} />
            {showReady && <ReadyRow ready={readyCount} total={readiness.length} onPress={onReady} />}
            {/* Not before the room is loaded: an empty list would say "No one here yet". */}
            {room && (
              <MemberList
                members={members}
                myUserId={myUserId}
                hostId={room?.host_id ?? null}
                leaderId={room?.mode === "leader" ? (room?.leader_id ?? null) : null}
                insights={insights.perMember}
                sosUserIds={sos.activeUserIds}
                statuses={quick.byUser}
                serverNowMs={quick.serverNowMs}
                nowMs={nowMs}
                units={units}
                onSelectMember={onSelectMember}
                onToggleFocus={toggleFocus}
                onLongPressMember={openMemberActions}
                selectedIds={focusUserIds}
                groups={sheetGroups}
                restTitle="Not in a car"
              />
            )}
            {d === "full" && room && (
              <RoomFacts
                code={room.code}
                copied={copied}
                travelerCount={travelerCount}
                spectatorCount={spectatorCount}
                onCopyCode={() => void copyCode()}
                onInvite={onInvite}
                onSettings={onSettings}
                onLeave={leave}
                onReady={isTraveler && readiness.length > 1 && !showReady ? onReady : null}
                onDriveView={
                  isTraveler && me?.pos && myUserId && !myArrived
                    ? () => {
                        useUiStore.getState().setRideWith(myUserId);
                        setDetent("peek");
                      }
                    : null
                }
                onSendEtas={etaText ? sendEtas : null}
                routeMap={isTraveler && !myArrived ? routeMap : null}
              />
            )}
          </>
        )}
        renderFooter={
          // While guiding to your destination the banner is the control.
          pinnedOverride
            ? () => <Button label={pinnedOverride.label} testID={pinnedOverride.testID} onPress={pinnedOverride.onPress} />
            : action && !(guide.active && nav?.kind === "dest" && action === "navigate")
              ? () => <SheetFooter action={action} onAction={runAction} />
              : undefined
        }
      />
    </View>
  );
}

/** "Asha · 62 km/h", or how old it is when they've gone quiet. */
function rideLabel(m: MemberLive, myUserId: string | null, units: DistanceUnit, nowMs: number): string {
  const name = m.userId === myUserId ? "You" : m.name;
  const age = staleAge(m, nowMs);
  if (age != null && age >= 60_000) return `${name} · ${formatAgo(age)}`;
  const speed = m.pos?.speed;
  if (speed == null || !m.moving) return name;
  return `${name} · ${units === "mi" ? `${Math.round(speed * 2.237)} mph` : `${Math.round(speed * 3.6)} km/h`}`;
}

/**
 * Own-connection banner. A brief blip just says "Reconnecting…"; a real
 * dropout says how old the position your buds can see is.
 */
function connBannerText(
  connection: string,
  sinceMs: number,
  lastSentAtMs: number | null,
  nowMs: number,
): string {
  if (connection !== "reconnecting") return "Connecting…";
  if (nowMs - sinceMs < 15_000) return "Reconnecting…";
  if (lastSentAtMs == null) return "No signal · waiting to send your location";
  const age = nowMs - lastSentAtMs;
  return age < 60_000 ? "No signal · reconnecting" : `No signal · last sent ${formatAgo(age)}`;
}
