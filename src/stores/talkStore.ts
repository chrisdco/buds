import { create } from "zustand";

import type { Clip } from "@/features/talk/clip";

export type MyTalk =
  | { phase: "idle" }
  /** Finger down, the microphone is opening (or still has to be allowed). */
  | { phase: "starting" }
  | { phase: "recording"; startedAtMs: number };

interface TalkState {
  me: MyTalk;
  /** The finger has slid far enough that letting go throws it away. */
  canceling: boolean;
  /** Who is holding the button right now, until when to believe it. */
  talking: Record<string, number>;
  playing: Clip | null;
  /** Arrived but not played: sound is off, or the phone was busy. Oldest first. */
  unheard: Clip[];
  /** Just played, for a moment: "Play again". */
  last: Clip | null;
  /** Yours just went out, for a moment. */
  sent: boolean;
}

const EMPTY: TalkState = { me: { phase: "idle" }, canceling: false, talking: {}, playing: null, unheard: [], last: null, sent: false };

/** What the talk button and its pill show. The work is in features/talk. */
export const useTalkStore = create<TalkState>()(() => EMPTY);

export function resetTalkStore(): void {
  useTalkStore.setState(EMPTY, true);
}

/** Someone's voice is on the speaker, or the microphone is open. */
export function talkBusy(s: TalkState = useTalkStore.getState()): boolean {
  return s.playing != null || s.me.phase !== "idle";
}
