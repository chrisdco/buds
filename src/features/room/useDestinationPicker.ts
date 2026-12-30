import type { CameraRef, LngLat, MapRef } from "@maplibre/maplibre-react-native";
import { useEffect, useRef, useState, type RefObject } from "react";

import type { SheetDetent } from "@/features/room/RoomSheet";
import type { ModeStrategy } from "@/modes/types";
import { haversineMeters, isNullIsland } from "@/lib/geo";
import { ensureTripPack } from "@/services/map/offlinePacks";
import { reversePlace } from "@/services/places/photon";
import { roomsRpc } from "@/services/rpc/rooms";
import { useRoomStore } from "@/stores/roomStore";
import { useUiStore } from "@/stores/uiStore";
import type { MemberLive, RoomRow } from "@/types/contracts";

// Picking a destination on the room map: long-press or a search pick seeds
// adjust-pin mode, the user drags the map to fine-tune, then confirms. The pin
// is drawn at the exact map center, so the camera flies the pick there and
// every confirm reads getCenter() — what the pin points at is what's saved.

export interface AdjustDraft {
  lat: number;
  lng: number;
  label: string;
  /** Second line under the name (street, area); null while unknown. */
  address: string | null;
  /** "search": named by the pick until dragged away; "pin": named by what's there. */
  source: "search" | "pin";
}

/** Dragging a search pick further than this renames it from the map. */
const RENAME_AFTER_M = 40;

function setDestinationAndWarm(args: Parameters<typeof roomsRpc.setDestination>[0]): void {
  if (isNullIsland(args.lat, args.lng)) {
    useUiStore.getState().pushAlerts([{ id: "dest-err", severity: "warn", title: "Couldn't set destination" }]);
    return;
  }
  void roomsRpc.setDestination(args).then((r) => {
    if (!r.ok) {
      useUiStore.getState().pushAlerts([
        { id: "dest-err", severity: "warn", title: "Couldn't set destination" },
      ]);
    } else {
      void ensureTripPack(args.lat, args.lng);
    }
  });
}

export function useDestinationPicker(args: {
  room: RoomRow | null;
  myUserId: string | null;
  myMemberId: string | null;
  membersMap: Record<string, MemberLive>;
  strategy: ModeStrategy;
  isHost: boolean;
  /** Event rooms: a confirmed pick is added to the itinerary instead. */
  eventStops?: boolean;
  cameraRef: RefObject<CameraRef | null>;
  mapRef: RefObject<MapRef | null>;
  detent: SheetDetent;
  setDetent: (d: SheetDetent) => void;
}) {
  const { room, myUserId, myMemberId, membersMap, strategy, isHost } = args;
  const { cameraRef, mapRef, detent, setDetent } = args;
  const destDraft = useUiStore((s) => s.destDraft);
  // Coords track the live map center while active.
  const [adjust, setAdjust] = useState<AdjustDraft | null>(null);
  // Detent to restore when adjust-pin mode ends: adjusting drops the sheet to
  // peek so the screen-centered pin (= the map center) is never covered.
  const detentBeforeAdjust = useRef<SheetDetent | null>(null);
  // Where a search pick landed: drags within RENAME_AFTER_M keep its name.
  const searchAnchor = useRef<{ lat: number; lng: number } | null>(null);
  const lookup = useRef<AbortController | null>(null);

  // Name the pin from the map (nearest shop / building / street), like a
  // ride app's "set on map". The newest drag wins; failures keep the name.
  const nameFromMap = (lat: number, lng: number) => {
    lookup.current?.abort();
    const ctrl = new AbortController();
    lookup.current = ctrl;
    void reversePlace(lat, lng, ctrl.signal)
      .then((hit) => {
        if (ctrl.signal.aborted || !hit) return;
        setAdjust((prev) =>
          prev && prev.source === "pin" && prev.lat === lat && prev.lng === lng
            ? { ...prev, label: hit.name, address: hit.address || null }
            : prev,
        );
      })
      .catch(() => {});
  };

  const begin = (lat: number, lng: number, label: string, zoom?: number, source: "search" | "pin" = "pin") => {
    if (detentBeforeAdjust.current == null) detentBeforeAdjust.current = detent;
    setDetent("peek");
    cameraRef.current?.easeTo({ center: [lng, lat], ...(zoom != null ? { zoom } : {}), duration: 600 });
    searchAnchor.current = source === "search" ? { lat, lng } : null;
    setAdjust({ lat, lng, label, address: null, source });
    if (source === "pin") nameFromMap(lat, lng);
  };

  const end = () => {
    lookup.current?.abort();
    lookup.current = null;
    searchAnchor.current = null;
    setAdjust(null);
    if (detentBeforeAdjust.current != null) {
      setDetent(detentBeforeAdjust.current);
      detentBeforeAdjust.current = null;
    }
  };

  const onLongPress = (lngLat: LngLat) => {
    if (!room || !myUserId) return;
    const [lng, lat] = lngLat;
    const policy = strategy.destinationPolicy;

    if (membersMap[myUserId]?.role === "spectator") {
      useUiStore.getState().pushAlerts([
        { id: "dest-spectator", severity: "info", title: "Spectators just watch" },
      ]);
      return;
    }

    if (policy === "room") {
      if (!isHost) {
        useUiStore.getState().pushAlerts([
          {
            id: "dest-host-only",
            severity: "info",
            title: "Only the host sets the destination in this mode",
          },
        ]);
        return;
      }
      begin(lat, lng, "Meet point");
      return;
    }

    if (policy === "leader-position" && room.leader_id !== myUserId) {
      const leaderName = room.leader_id
        ? (membersMap[room.leader_id]?.name ?? "the leader")
        : "the leader";
      useUiStore.getState().pushAlerts([
        { id: "dest-follow", severity: "info", title: `You're following ${leaderName}` },
      ]);
      return;
    }

    begin(lat, lng, "Destination");
  };

  // Search picks land here via the store: fly the pin into view, then hand to
  // adjust mode so the same policy gates + confirm apply. Deferred to a
  // microtask: consuming external-store state synchronously in an effect is a
  // cascading-render hazard (zigzag: search screen set -> this effect set).
  useEffect(() => {
    if (!destDraft) return;
    const draft = destDraft;
    queueMicrotask(() => {
      useUiStore.getState().setDestDraft(null);
      begin(draft.lat, draft.lng, draft.label, 15, "search");
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [destDraft]);

  // While adjusting, the pin stays screen-centered: track the live map center
  // as the user drags (fires on gesture end, not per frame). Only the user's
  // own drags move the pick: a programmatic move (a fresh map settling from
  // its world view at 0,0, a fly-in cut short, auto-follow) would otherwise
  // overwrite it, so those just bring the camera back to the pick.
  const onRegionChange = (userInteraction: boolean) => {
    if (!adjust) return;
    if (!userInteraction) {
      const target = adjust;
      void mapRef.current
        ?.getCenter()
        .then(([lng, lat]) => {
          const off = haversineMeters(target.lat, target.lng, lat, lng);
          if (off > RENAME_AFTER_M) {
            // Far off (still the world view): zoom in as the fly-in would have.
            const zoom = off > 5_000 ? { zoom: 15 } : {};
            cameraRef.current?.easeTo({ center: [target.lng, target.lat], ...zoom, duration: 400 });
          }
        })
        .catch(() => {});
      return;
    }
    void mapRef.current
      ?.getCenter()
      .then(([lng, lat]) => {
        const anchor = searchAnchor.current;
        const keepName = anchor != null && haversineMeters(anchor.lat, anchor.lng, lat, lng) < RENAME_AFTER_M;
        if (!keepName) searchAnchor.current = null;
        setAdjust((prev) => (prev ? { ...prev, lat, lng, source: keepName ? prev.source : "pin" } : prev));
        if (!keepName) nameFromMap(lat, lng);
      })
      .catch(() => {});
  };

  const confirm = () => {
    if (!room || !myUserId || !adjust) return;
    const { lat, lng, label } = adjust;
    if (args.eventStops) {
      if (isNullIsland(lat, lng)) return;
      void roomsRpc.addEventStop(room.id, { lat, lng, label }).then((r) => {
        useUiStore.getState().pushAlerts([
          r.ok
            ? { id: "event-add", severity: "info", title: `Added ${label} to the itinerary` }
            : { id: "event-add-err", severity: "warn", title: "Couldn't add the stop" },
        ]);
      });
      end();
      return;
    }
    const roomLevel = strategy.destinationPolicy === "room";
    const save = () => {
      if (roomLevel) {
        setDestinationAndWarm({ roomId: room.id, lat, lng, label });
      } else if (myMemberId) {
        setDestinationAndWarm({ roomId: room.id, lat, lng, label, memberId: myMemberId });
      }
    };
    // Tapping "Set destination" on the pin card is the confirmation. A second
    // sheet only earns its place when it replaces a destination already set.
    const { destRoom, destByMember } = useRoomStore.getState();
    const current = roomLevel ? destRoom : myMemberId ? destByMember[myMemberId] : undefined;
    if (!current) {
      save();
      end();
      return;
    }
    // Unnamed pins share the default label: "X instead of X" says nothing.
    const sameName = label === current.label;
    void (async () => {
      const ok = await useUiStore.getState().requestConfirm(
        roomLevel
          ? {
              title: "Change where you're all going?",
              body: sameName
                ? "Everyone will head to the new pin instead."
                : `Everyone will head to ${label} instead of ${current.label}.`,
              confirmLabel: "Change destination",
              destructive: false,
            }
          : {
              title: "Change your destination?",
              body: sameName ? "You'll head to the new pin instead." : `${label} instead of ${current.label}.`,
              confirmLabel: "Change destination",
              destructive: false,
            },
      );
      if (ok) save();
      end();
    })();
  };

  // "Regroup here": the pin becomes a stop in front of the destination
  // (modes/stop.ts) instead of replacing it. Host or Convoy leader only;
  // set_stop() checks too.
  const regroup = () => {
    if (!room || !adjust) return;
    const { lat, lng } = adjust;
    const label = adjust.label === "Destination" || adjust.label === "Meet point" ? "Regroup" : adjust.label;
    if (isNullIsland(lat, lng)) return;
    void roomsRpc.setStop(room.id, lat, lng, label).then((r) => {
      if (!r.ok) {
        useUiStore.getState().pushAlerts([{ id: "stop-err", severity: "warn", title: "Couldn't set the regroup stop" }]);
      }
    });
    end();
  };

  return { adjust, onLongPress, onRegionChange, confirm, regroup, cancel: end };
}
