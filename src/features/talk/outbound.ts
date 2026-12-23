import * as Haptics from "expo-haptics";
import { Linking } from "react-native";

import { randomUuid } from "@/lib/ids";
import { serverNowMs } from "@/lib/time";
import { activeRoomId, isRoomChannelLive, sendEvt } from "@/services/realtime/roomChannel";
import { useSessionStore } from "@/stores/sessionStore";
import { useTalkStore } from "@/stores/talkStore";
import { useUiStore } from "@/stores/uiStore";
import { askForMic, discardRecording, micAccess, startRecording, stopRecording, type MicAccess } from "./audio";
import { MAX_MS, MIN_MS } from "./clip";
import { holdPlayback, resumePlayback } from "./inbound";

// Your side of hold to talk: press, speak, let go.

let access: MicAccess = "ask";
let turn = 0;
let roomId: string | null = null;
let limit: ReturnType<typeof setTimeout> | null = null;
/** How long "Sent" stays: long enough to glance at. */
const SENT_MS = 1_400;
let sentTimer: ReturnType<typeof setTimeout> | null = null;

const say = (title: string) => useUiStore.getState().pushAlerts([{ id: `talk-me-${Date.now()}`, severity: "info", title }]);
const buzz = (style: Haptics.ImpactFeedbackStyle) => void Haptics.impactAsync(style).catch(() => {});

/** Looked up before the first press, so the first press can just record. */
export async function checkMic(): Promise<void> {
  access = await micAccess().catch(() => "ask" as const);
}

export async function pressTalk(): Promise<void> {
  if (useTalkStore.getState().me.phase !== "idle") return;
  const mine = ++turn;
  useTalkStore.setState({ me: { phase: "starting" }, canceling: false, sent: false });
  // Asking happens on letting go: a sheet under a pressing finger is no good.
  if (access !== "granted" || !isRoomChannelLive()) return;
  roomId = activeRoomId();
  holdPlayback();
  try {
    await startRecording();
  } catch {
    if (mine !== turn) return;
    turn++;
    void discardRecording();
    idle();
    say("Couldn't start the microphone");
    return;
  }
  // Let go, or left the room, while it was opening.
  if (mine !== turn || useTalkStore.getState().me.phase !== "starting") return void discardRecording().then(resumePlayback);
  buzz(Haptics.ImpactFeedbackStyle.Medium);
  useTalkStore.setState({ me: { phase: "recording", startedAtMs: Date.now() } });
  tellTalking(true);
  limit = setTimeout(() => void releaseTalk(), MAX_MS);
}

export function setCanceling(on: boolean): void {
  const s = useTalkStore.getState();
  if (s.me.phase !== "recording" || s.canceling === on) return;
  buzz(Haptics.ImpactFeedbackStyle.Light);
  useTalkStore.setState({ canceling: on });
}

export async function releaseTalk(): Promise<void> {
  const { me, canceling } = useTalkStore.getState();
  if (me.phase === "idle") return;
  turn++;
  if (limit) clearTimeout(limit);
  if (me.phase === "starting") {
    idle();
    if (access !== "granted") return void allowMic();
    say(isRoomChannelLive() ? "Hold the button while you talk" : "No connection. Try again in a moment");
    return;
  }
  const ms = Math.min(MAX_MS, Date.now() - me.startedAtMs);
  if (canceling || ms < MIN_MS) {
    tellTalking(false);
    await discardRecording();
    idle();
    if (!canceling) say("Hold the button while you talk");
    return;
  }
  const mine = turn;
  const data = await stopRecording();
  if (mine !== turn || activeRoomId() !== roomId) return; // left meanwhile
  idle();
  const u = useSessionStore.getState().userId;
  if (!data || !u || !isRoomChannelLive()) {
    tellTalking(false);
    // Not kept for later: "turn left here" is no use in five minutes.
    say(data ? "Couldn't send that. No connection" : "Couldn't record that. Try again");
    return;
  }
  sendEvt({ k: "talk", u, t: serverNowMs(), id: randomUuid(), ms, d: data });
  buzz(Haptics.ImpactFeedbackStyle.Light);
  useTalkStore.setState({ sent: true });
  if (sentTimer) clearTimeout(sentTimer);
  sentTimer = setTimeout(() => useTalkStore.setState({ sent: false }), SENT_MS);
}

/** The app went away, a call came in, or the room closed. */
export function abortTalk(): void {
  if (useTalkStore.getState().me.phase === "idle") return;
  turn++;
  if (limit) clearTimeout(limit);
  tellTalking(false);
  void discardRecording().then(resumePlayback);
  useTalkStore.setState({ me: { phase: "idle" }, canceling: false });
}

function idle(): void {
  useTalkStore.setState({ me: { phase: "idle" }, canceling: false });
  resumePlayback();
}

function tellTalking(on: boolean): void {
  const u = useSessionStore.getState().userId;
  if (u) sendEvt({ k: "talking", u, t: serverNowMs(), on });
}

async function allowMic(): Promise<void> {
  const ui = useUiStore.getState();
  access = await micAccess().catch(() => "ask" as const);
  if (access === "granted") return say("Hold the button while you talk");
  if (access === "blocked") {
    const open = await ui.requestConfirm({
      title: "The microphone is off for Buds",
      body: "Turn it on in your phone's settings to talk to your buds.",
      confirmLabel: "Open settings",
      cancelLabel: "Not now",
      destructive: false,
    });
    if (open) void Linking.openSettings().catch(() => {});
    return;
  }
  const yes = await ui.requestConfirm({
    title: "Talk to your buds",
    body: "Hold the button, speak, let go: everyone on this trip hears it. Buds only listens while you hold, and keeps no recordings.",
    confirmLabel: "Allow the microphone",
    cancelLabel: "Not now",
    destructive: false,
  });
  if (!yes) return;
  access = await askForMic().catch(() => "ask" as const);
  if (access === "granted") say("Ready. Hold the button and talk");
}
