import { AppState } from "react-native";

import type { LocalAlert } from "@/events/alertEngine";
import { serverNowMs } from "@/lib/time";
import { notifyAlert } from "@/services/notifications";
import { sendEvt } from "@/services/realtime/roomChannel";
import { useMembersStore } from "@/stores/membersStore";
import { usePlacesStore } from "@/stores/placesStore";
import { useSessionStore } from "@/stores/sessionStore";
import { useUiStore } from "@/stores/uiStore";
import { useWatchStore } from "@/stores/watchStore";
import type { RoomEvt, WatchPlaceKind } from "@/types/contracts";

// "Tell me when they arrive" (docs/product-plan.md, stage 2), the Find My
// model: a bud asks for one alert when someone reaches a place of the
// asker's (their own spot, or their saved Home/Work), the other person says
// yes or no, and the asker's phone watches. Trip destinations already
// announce arrivals to everyone, so the places here are the asker's own.
// Everything travels over the room channel; nothing is stored.

/** Arrival radius for a watch: a person or a building, with GPS drift. */
export const WATCH_RADIUS_M = 100;

export interface WatchPlace {
  kind: WatchPlaceKind;
  lat: number;
  lng: number;
}

/** Places I can ask about: where I am (if known), then my saved Home/Work. */
export function watchPlacesFor(myUserId: string | null): WatchPlace[] {
  const out: WatchPlace[] = [];
  const me = myUserId ? useMembersStore.getState().members[myUserId] : undefined;
  if (me?.pos) out.push({ kind: "me", lat: me.pos.lat, lng: me.pos.lng });
  const { home, work } = usePlacesStore.getState().saved;
  if (home) out.push({ kind: "home", lat: home.lat, lng: home.lng });
  if (work) out.push({ kind: "work", lat: work.lat, lng: work.lng });
  return out;
}

/** Action label on the asker's side. */
export function watchActionLabel(kind: WatchPlaceKind): string {
  if (kind === "me") return "Tell me when they get to me";
  return `Tell me when they reach my ${kind === "home" ? "Home" : "Work"}`;
}

/** The question the other person answers. */
export function watchAskText(kind: WatchPlaceKind, askerName: string): { title: string; body: string } {
  const where = kind === "me" ? "when you get to them" : `when you reach their ${kind === "home" ? "home" : "work"}`;
  return {
    title: `Let ${askerName} know?`,
    body: `${askerName} would like one alert ${where}. Buds tells them once, then stops.`,
  };
}

/** The alert the asker gets. The arrive: prefix files it under Arrivals. */
export function watchArrivedAlert(id: string, kind: WatchPlaceKind, name: string): LocalAlert {
  return {
    id: `arrive:watch:${id}`,
    severity: "info",
    title: kind === "me" ? `${name} is here` : `${name} reached your ${kind === "home" ? "Home" : "Work"}`,
  };
}

function newId(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

function nameOf(userId: string): string {
  return useMembersStore.getState().members[userId]?.name ?? "A bud";
}

/** Ask `targetUserId` for an alert when they reach `place`. */
export function askArrivalWatch(targetUserId: string, place: WatchPlace): void {
  const me = useSessionStore.getState().userId;
  if (!me || me === targetUserId) return;
  const id = newId();
  useWatchStore.getState().add({
    id,
    targetUserId,
    lat: place.lat,
    lng: place.lng,
    place: place.kind,
    status: "asked",
  });
  sendEvt({ k: "watch_ask", u: me, t: serverNowMs(), to: targetUserId, id, pk: place.kind });
  useUiStore.getState().pushAlerts([
    { id: `watch-asked:${id}`, severity: "info", title: `Asked ${nameOf(targetUserId)}`, body: "You'll hear when they answer." },
  ]);
}

export function cancelArrivalWatch(targetUserId: string): void {
  useWatchStore.getState().remove(targetUserId);
}

/**
 * Shows the next waiting ask (one at a time) and sends the answer. Called by
 * the room screen whenever asks change while the app is in front.
 */
export async function answerNextAsk(): Promise<void> {
  const ask = useWatchStore.getState().takeAsk();
  const me = useSessionStore.getState().userId;
  if (!ask || !me) return;
  const text = watchAskText(ask.place, nameOf(ask.fromUserId));
  const ok = await useUiStore.getState().requestConfirm({
    title: text.title,
    body: text.body,
    confirmLabel: "Allow",
    cancelLabel: "Not now",
    destructive: false,
  });
  sendEvt({ k: ok ? "watch_ok" : "watch_no", u: me, t: serverNowMs(), to: ask.fromUserId, id: ask.id });
}

const PLACE_KINDS: readonly string[] = ["me", "home", "work"];

/** Inbound watch_* events (peer payloads: shape-checked here). */
export function handleWatchEvt(evt: RoomEvt): void {
  if (evt.k !== "watch_ask" && evt.k !== "watch_ok" && evt.k !== "watch_no") return;
  const me = useSessionStore.getState().userId;
  if (!me || evt.to !== me || typeof evt.id !== "string" || evt.id.length > 40) return;

  if (evt.k === "watch_ask") {
    if (!PLACE_KINDS.includes(evt.pk)) return;
    useWatchStore.getState().addAsk({ id: evt.id, fromUserId: evt.u, place: evt.pk });
    if (AppState.currentState !== "active") {
      void notifyAlert({
        id: `watch-ask:${evt.id}`,
        severity: "info",
        title: `${nameOf(evt.u)} asked for a heads-up`,
        body: "Open Buds to answer.",
      });
    }
    return;
  }

  const name = nameOf(evt.u);
  if (evt.k === "watch_ok") {
    if (!useWatchStore.getState().approve(evt.u, evt.id)) return;
    useUiStore.getState().pushAlerts([
      { id: `watch-ok:${evt.id}`, severity: "info", title: `${name} said yes`, body: "You'll get one alert when they arrive." },
    ]);
  } else {
    if (!useWatchStore.getState().remove(evt.u, evt.id)) return;
    useUiStore.getState().pushAlerts([
      { id: `watch-no:${evt.id}`, severity: "info", title: `${name} didn't share their arrival` },
    ]);
  }
}
