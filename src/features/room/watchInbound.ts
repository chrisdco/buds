import { AppState } from "react-native";

import { notifyAlert } from "@/services/notifications";
import { useMembersStore } from "@/stores/membersStore";
import { useSessionStore } from "@/stores/sessionStore";
import { useUiStore } from "@/stores/uiStore";
import { useWatchStore } from "@/stores/watchStore";
import type { RoomEvt } from "@/types/contracts";

// Inbound side of "Tell me when they arrive" (see arrivalWatch.ts). Kept
// apart from the sending side: the room channel's dispatcher imports this,
// and the sending side imports the room channel.

function nameOf(userId: string): string {
  return useMembersStore.getState().members[userId]?.name ?? "A bud";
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
