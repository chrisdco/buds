import * as Speech from "expo-speech";
import { AppState } from "react-native";

import { notifyAlert } from "@/services/notifications";
import { useMembersStore } from "@/stores/membersStore";
import { useSessionStore } from "@/stores/sessionStore";
import { resetTalkStore, talkBusy, useTalkStore } from "@/stores/talkStore";
import { discardRecording, play, stopPlaying } from "./audio";
import { MAX_MS, readClip, type Clip } from "./clip";

// Voices from the others: one at a time, in the order they came, never over
// a spoken alert or while your own microphone is open.

const MAX_WAITING = 5;
/** How long "Play again" stays. */
const AGAIN_MS = 6_000;

let queue: Clip[] = [];
let running = false;
let session = 0;
let againTimer: ReturnType<typeof setTimeout> | null = null;

export function handleTalkEvt(evt: Record<string, unknown>): void {
  const from = evt.u as string;
  // Only people we can see in the room.
  if (from === useSessionStore.getState().userId || !useMembersStore.getState().members[from]) return;
  if (evt.k === "talking") {
    setTalking(from, evt.on === true);
    return;
  }
  const clip = readClip(evt);
  if (!clip) return;
  setTalking(from, false);
  const { playing, unheard } = useTalkStore.getState();
  if ([playing, ...queue, ...unheard].some((c) => c?.id === clip.id && c.userId === clip.userId)) return;
  if (useSessionStore.getState().tripPrefs.talk) {
    queue = [...queue, clip].slice(-MAX_WAITING);
    void run();
  } else {
    keep(clip);
  }
}

function setTalking(userId: string, on: boolean): void {
  const now = Date.now();
  const talking = Object.fromEntries(Object.entries(useTalkStore.getState().talking).filter(([u, until]) => u !== userId && until > now));
  // If the "stopped" never arrives, it stops by itself.
  const until = now + MAX_MS + 3_000;
  if (on) {
    talking[userId] = until;
    setTimeout(() => {
      if (useTalkStore.getState().talking[userId] === until) setTalking(userId, false);
    }, until - now);
  }
  useTalkStore.setState({ talking });
}

function keep(clip: Clip): void {
  useTalkStore.setState((s) => ({ unheard: [...s.unheard, clip].slice(-MAX_WAITING) }));
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function speechDone(): Promise<void> {
  for (let i = 0; i < 25 && (await Speech.isSpeakingAsync().catch(() => false)); i++) await wait(300);
}

async function run(): Promise<void> {
  if (running) return;
  running = true;
  const mine = session;
  try {
    while (queue.length > 0) {
      await speechDone();
      if (mine !== session || talkBusy()) return;
      const [clip, ...rest] = queue;
      if (!clip) return;
      queue = rest;
      if (againTimer) clearTimeout(againTimer);
      useTalkStore.setState({ playing: clip, last: null });
      const how = await play(clip.data, clip.ms);
      if (mine !== session) return;
      useTalkStore.setState({ playing: null, last: how === "blocked" ? null : clip });
      if (how === "blocked") {
        keep(clip);
        if (AppState.currentState !== "active") {
          const name = useMembersStore.getState().members[clip.userId]?.name ?? "A bud";
          void notifyAlert({ id: `talk-${clip.userId}-${clip.id}`, severity: "info", title: `${name} said something`, body: "Open Buds to hear it." });
        }
      } else {
        againTimer = setTimeout(() => useTalkStore.setState({ last: null }), AGAIN_MS);
      }
    }
  } finally {
    if (mine === session) running = false;
  }
}

/** The microphone closed: whatever waited can play now. */
export function resumePlayback(): void {
  void run();
}

/** Your turn: the voice on the speaker stops, and plays from the start after. */
export function holdPlayback(): void {
  const { playing } = useTalkStore.getState();
  if (!playing) return;
  queue = [playing, ...queue];
  stopPlaying();
}

/** The pill was tapped: play what's waiting, or the last one again. */
export function playWaiting(): void {
  const { unheard, last, playing } = useTalkStore.getState();
  if (playing) return stopPlaying();
  const next = unheard.length > 0 ? unheard : last ? [last] : [];
  if (next.length === 0) return;
  useTalkStore.setState({ unheard: [], last: null });
  queue = [...next, ...queue];
  void run();
}

export function dismissTalk(): void {
  stopPlaying();
  useTalkStore.setState({ unheard: [], last: null });
}

/** Leaving the room: nothing said in it stays on the phone. */
export function resetTalk(): void {
  session++;
  running = false;
  queue = [];
  if (againTimer) clearTimeout(againTimer);
  stopPlaying();
  void discardRecording();
  resetTalkStore();
}
