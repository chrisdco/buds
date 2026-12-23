import {
  AudioModule,
  createAudioPlayer,
  getRecordingPermissionsAsync,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  type AudioPlayer,
  type AudioRecorder,
} from "expo-audio";
import { Directory, File, Paths } from "expo-file-system";

import { MAX_MS } from "./clip";

// The microphone and the speaker. The only file here that touches either.

export type MicAccess = "granted" | "ask" | "blocked";

export async function micAccess(): Promise<MicAccess> {
  const p = await getRecordingPermissionsAsync();
  return p.granted ? "granted" : p.canAskAgain ? "ask" : "blocked";
}

export async function askForMic(): Promise<MicAccess> {
  const p = await requestRecordingPermissionsAsync();
  return p.granted ? "granted" : p.canAskAgain ? "ask" : "blocked";
}

let modeSet = false;
async function setMode(): Promise<void> {
  if (modeSet) return;
  await setAudioModeAsync({
    // Like spoken directions: heard over a silent ringer, music turns down.
    playsInSilentMode: true,
    interruptionMode: "duckOthers",
    // Someone is driving with a maps app in front.
    shouldPlayInBackground: true,
    allowsRecording: false,
    shouldRouteThroughEarpiece: false,
  });
  modeSet = true;
}

// Speech at 24 kbps, one channel. voice_communication asks the phone to
// take its own speaker and the road out of it.
const RECORDING = {
  extension: ".m4a",
  sampleRate: 16_000,
  numberOfChannels: 1,
  bitRate: 24_000,
  isMeteringEnabled: true,
  outputFormat: "mpeg4",
  audioEncoder: "aac",
  audioSource: "voice_communication",
} as const;

let recorder: AudioRecorder | null = null;

/** Resolves once the microphone is really listening. */
export async function startRecording(): Promise<void> {
  await setMode();
  dropRecorder();
  const r = new AudioModule.AudioRecorder(RECORDING);
  recorder = r;
  await r.prepareToRecordAsync();
  // The caller stops it on time; this is for when it can't.
  if (recorder === r) r.record({ forDuration: MAX_MS / 1000 + 0.5 });
}

/** The recording as base64, or null if there's nothing in it. */
export async function stopRecording(): Promise<string | null> {
  const r = recorder;
  if (!r) return null;
  recorder = null;
  let uri: string | null = null;
  try {
    await r.stop();
    uri = r.uri;
    return uri ? await new File(uri).base64() : null;
  } catch {
    return null;
  } finally {
    r.release();
    if (uri) deleteFile(uri);
  }
}

export async function discardRecording(): Promise<void> {
  await stopRecording();
}

function dropRecorder(): void {
  if (recorder) void stopRecording();
}

/** How loud it is right now, 0 to 1. */
export function micLevel(): number {
  try {
    const db = recorder?.getStatus().metering ?? -60;
    return Math.min(1, Math.max(0, (db + 45) / 40));
  } catch {
    return 0;
  }
}

function deleteFile(uri: string): void {
  try {
    const f = new File(uri);
    if (f.exists) f.delete();
  } catch {
    // The cache is cleared by the phone sooner or later.
  }
}

let current: { player: AudioPlayer; end: (how: PlayEnd) => void } | null = null;
let n = 0;

/** "blocked": a phone call has the speaker, or Android refused it. */
export type PlayEnd = "played" | "stopped" | "blocked";

export async function play(data: string, ms: number): Promise<PlayEnd> {
  stopPlaying();
  let uri: string;
  try {
    await setMode();
    const dir = new Directory(Paths.cache, "talk");
    if (!dir.exists) dir.create({ intermediates: true });
    const file = new File(dir, `${Date.now()}-${n++}.m4a`);
    file.write(data, { encoding: "base64" });
    uri = file.uri;
  } catch {
    return "blocked";
  }
  return new Promise((resolve) => {
    const player = createAudioPlayer({ uri }, { updateInterval: 200 });
    let started = false;
    const end = (how: PlayEnd) => {
      if (current?.player !== player) return;
      current = null;
      clearTimeout(noStart);
      clearTimeout(tooLong);
      sub.remove();
      player.remove();
      deleteFile(uri);
      resolve(how);
    };
    current = { player, end };
    const sub = player.addListener("playbackStatusUpdate", (s) => {
      if (s.playing) started = true;
      if (s.didJustFinish) end("played");
      else if (s.error) end("blocked");
    });
    const noStart = setTimeout(() => {
      if (!started) end("blocked");
    }, 3_000);
    const tooLong = setTimeout(() => end("played"), ms + 6_000);
    player.play();
  });
}

export function stopPlaying(): void {
  current?.end("stopped");
}
