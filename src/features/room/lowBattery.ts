import * as Battery from "expo-battery";
import { AppState } from "react-native";

import { roomsRpc } from "@/services/rpc/rooms";
import { serverNowMs } from "@/lib/time";
import { useMembersStore } from "@/stores/membersStore";
import { useRoomStore } from "@/stores/roomStore";
import { useSessionStore } from "@/stores/sessionStore";
import { useUiStore } from "@/stores/uiStore";

import { isActive } from "./statuses";

// "Low battery" sets itself (docs/next-features.md §1), so a phone that dies
// mid-trip explains its silence first. Off by default: the first time it
// would help, Buds asks.

export const LOW_LEVEL = 0.15;
/** Back above this (or on a charger) the next low spell counts as new. */
export const OK_LEVEL = 0.2;
const CHECK_MS = 60_000;

/** One low spell: what we've already done about it. */
export interface LowSpell {
  sent: boolean;
  asked: boolean;
}
export const NEW_SPELL: LowSpell = { sent: false, asked: false };

export type BatteryStep = "send" | "ask" | "clear" | "rearm" | null;

/** Pure: what to do about the battery now. `level` is 0..1, below 0 = unknown. */
export function batteryStep(args: {
  level: number;
  charging: boolean;
  auto: boolean;
  onScreen: boolean;
  /** Kind of my active status, if any. */
  myStatus: string | null;
  spell: LowSpell;
}): BatteryStep {
  const { level, charging, auto, onScreen, myStatus, spell } = args;
  if (level < 0) return null;
  if (charging || level > OK_LEVEL) {
    // Only take down what we put up.
    if (spell.sent && myStatus === "battery") return "clear";
    return spell.sent || spell.asked ? "rearm" : null;
  }
  // "Need fuel" says more than this would: never replace a status.
  if (level > LOW_LEVEL || spell.sent || myStatus) return null;
  if (auto) return "send";
  return onScreen && !spell.asked ? "ask" : null;
}

function mySituation() {
  const room = useRoomStore.getState().room;
  const userId = useSessionStore.getState().userId;
  const me = userId ? useMembersStore.getState().members[userId] : undefined;
  if (!room || !me || me.role !== "traveler" || !me.sharing || me.arrivedAt != null) return null;
  return { roomId: room.id, myStatus: isActive(me.status, serverNowMs()) ? me.status.k : null };
}

async function setBattery(roomId: string, on: boolean): Promise<boolean> {
  const res = await roomsRpc.setStatus(roomId, on ? { k: "battery" } : null);
  if (!res.ok) return false;
  useMembersStore.getState().applyMemberRow(res.member);
  if (on && AppState.currentState === "active") {
    useUiStore
      .getState()
      .pushAlerts([{ id: "battery-shared", severity: "info", title: "Your buds can see your battery is low" }]);
  }
  return true;
}

/** Runs for as long as the room is open; returns its stop. */
export function startLowBatteryWatch(): () => void {
  let spell = NEW_SPELL;
  let busy = false;
  let stopped = false;

  const check = async () => {
    if (busy || stopped) return;
    busy = true;
    try {
      const { batteryLevel, batteryState } = await Battery.getPowerStateAsync();
      const at = mySituation();
      if (!at || stopped) return;
      const step = batteryStep({
        level: batteryLevel,
        charging: batteryState === Battery.BatteryState.CHARGING || batteryState === Battery.BatteryState.FULL,
        auto: useSessionStore.getState().tripPrefs.lowBattery,
        onScreen: AppState.currentState === "active" && useUiStore.getState().confirm == null,
        myStatus: at.myStatus,
        spell,
      });
      if (step === "send") {
        if (await setBattery(at.roomId, true)) spell = { ...spell, sent: true };
      } else if (step === "clear") {
        if (await setBattery(at.roomId, false)) spell = NEW_SPELL;
      } else if (step === "rearm") {
        spell = NEW_SPELL;
      } else if (step === "ask") {
        spell = { ...spell, asked: true };
        const yes = await useUiStore.getState().requestConfirm({
          title: `Battery at ${Math.round(batteryLevel * 100)}%. Tell your buds?`,
          body: "They'll see “Low battery” by your name. Buds will do this by itself from now on; you can turn it off in Settings.",
          confirmLabel: "Tell them",
          cancelLabel: "Not now",
          destructive: false,
        });
        if (!yes || stopped) return;
        useSessionStore.getState().setTripPref("lowBattery", true);
        if (await setBattery(at.roomId, true)) spell = { ...spell, sent: true };
      }
    } catch {
      // No battery reading, or offline: the next minute tries again.
    } finally {
      busy = false;
    }
  };

  const timer = setInterval(() => void check(), CHECK_MS);
  // Not on the first frame: the room has to load first.
  const first = setTimeout(() => void check(), 5_000);
  return () => {
    stopped = true;
    clearInterval(timer);
    clearTimeout(first);
  };
}
