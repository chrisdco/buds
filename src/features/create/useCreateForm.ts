import { useLocalSearchParams, useRouter } from "expo-router";
import { useRef, useState } from "react";

import { activeRefFrom, setActiveRoom } from "@/lib/activeRoom";
import { parseCreateParams } from "@/lib/tripPresets";
import { knownEmoji } from "@/lib/tripEmoji";
import { roomsRpc } from "@/services/rpc/rooms";
import { usePlannedStore } from "@/stores/plannedStore";
import { useSessionStore } from "@/stores/sessionStore";
import { useUiStore } from "@/stores/uiStore";
import type { RoomSettings, RpcError } from "@/types/contracts";

import type { CreateFlow } from "./flows";

/** `own`: your current spot, which names the pin but not the trip. */
export type Dest = { lat: number; lng: number; label: string; own?: boolean };

export function createErrorMessage(error: RpcError): string {
  switch (error) {
    case "bad_name":
      return "Trip name must be 1–60 characters.";
    case "bad_display_name":
      return "Your name must be 1–24 characters.";
    case "bad_limit":
      return "Traveler limit must be between 1 and 10.";
    case "bad_expiry":
      return "That end time isn't valid.";
    case "bad_mode":
      return "That kind of trip isn't supported.";
    case "network":
      return "Couldn't reach Buds. Check your connection and try again.";
    default:
      return `Couldn't create the trip (${error}).`;
  }
}

/**
 * State + submit shared by every create flow. Each flow screen owns its own
 * questions and hands them in as room settings; this keeps name, limits,
 * expiry, destination and the RPC identical everywhere.
 */
export function useCreateForm(flow: CreateFlow) {
  const router = useRouter();
  const raw = useLocalSearchParams();
  const preset = parseCreateParams(raw);
  const displayName = useSessionStore((s) => s.displayName);
  // Asked only while no name is set; frozen at mount so the field doesn't
  // vanish after the first letter.
  const [askName] = useState(() => displayName.trim().length === 0);

  const [customName, setCustomName] = useState<string | null>(preset.name ?? null);
  const [dest, setDest] = useState<Dest | undefined>(preset.dest);
  const [limit, setLimit] = useState(raw.limit ? preset.limit : 10);
  // An explicit param wins (ideas, "go again"); otherwise the flow's default.
  const [hours, setHours] = useState<number | null>(raw.duration ? preset.durationHours : flow.defaultHours);
  const [emoji, setEmoji] = useState<string | null>(() => knownEmoji(raw.emoji));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Double-submit guard: `busy` lags a render, a second tap would create two rooms.
  const busyRef = useRef(false);

  // The trip is named after the place until you name it yourself.
  const name = customName ?? (dest && !dest.own ? dest.label.slice(0, 60) : flow.nameFor(displayName.trim()));

  const create = async (settings?: RoomSettings) => {
    if (busyRef.current) return;
    if (!displayName.trim()) {
      setError("Add your name so your buds know who you are.");
      return;
    }
    // An event starts at its first stop; later stops are added in the room.
    if (flow.kind === "event" && !dest) {
      setError("Pick the first stop.");
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const expiresAt = hours != null ? new Date(Date.now() + hours * 3_600_000).toISOString() : null;
      const result = await roomsRpc.createRoom({
        name: name.trim() || flow.nameFor(""),
        displayName: displayName.trim(),
        mode: flow.mode,
        travelerLimit: limit,
        expiresAt,
        settings: emoji ? { ...settings, emoji } : settings,
      });
      if (!result.ok) {
        setError(createErrorMessage(result.error));
        return;
      }
      const room = result.room;
      setActiveRoom(activeRefFrom(room, result.member));
      // Started from a plan ("Start now"): the room replaces it, and its
      // reminder would only nag.
      if (typeof raw.plan === "string") void usePlannedStore.getState().cancel(raw.plan);
      if (flow.kind === "event" && dest) {
        const r = await roomsRpc.startEvent(room.id, { label: dest.label, lat: dest.lat, lng: dest.lng });
        // Failing that, it's still a working meetup: pin the stop on the map.
        if (!r.ok) useUiStore.getState().setDestDraft({ lat: dest.lat, lng: dest.lng, label: dest.label });
      } else if (dest) {
        // Picked on purpose in this flow, so it's set straight away: the
        // room's pin, or in a convoy the leader's (the host leads at first).
        // Per-member modes keep the map's adjust flow, as does any failure
        // here, so the pick is never lost.
        let set = false;
        // Share until I get home sets your own pin, which the server watches.
        const roomLevel = flow.mode === "converge" || flow.mode === "formation";
        const mine = flow.mode === "leader" || (flow.mode === "solo" && settings?.stop_on_arrival === true);
        if (roomLevel || mine) {
          const r = await roomsRpc.setDestination({
            roomId: room.id,
            lat: dest.lat,
            lng: dest.lng,
            label: dest.label,
            memberId: roomLevel ? null : result.member.id,
          });
          set = r.ok;
        }
        if (!set) useUiStore.getState().setDestDraft({ lat: dest.lat, lng: dest.lng, label: dest.label });
      }
      // A room with nobody in it is the most common dead end: the room
      // opens its invite as soon as it has loaded.
      // Back from the map means Home, not the search that led here.
      const href = `/room/${room.id}?invite=1` as const;
      if (router.canDismiss()) {
        router.dismissAll();
        router.push(href);
      } else {
        router.replace(href);
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  return {
    askName,
    displayName,
    name,
    setName: setCustomName,
    mode: flow.mode,
    emoji,
    setEmoji,
    dest,
    setDest,
    limit,
    setLimit,
    hours,
    setHours,
    busy,
    error,
    create,
  };
}

export type CreateForm = ReturnType<typeof useCreateForm>;
