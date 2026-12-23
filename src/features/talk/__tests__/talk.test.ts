import * as audio from "@/features/talk/audio";
import { readClip } from "@/features/talk/clip";
import { handleTalkEvt, playWaiting, resetTalk } from "@/features/talk/inbound";
import { abortTalk, checkMic, pressTalk, releaseTalk, setCanceling } from "@/features/talk/outbound";
import { isRoomChannelLive, sendEvt } from "@/services/realtime/roomChannel";
import { useMembersStore } from "@/stores/membersStore";
import { DEFAULT_TRIP_PREFS, useSessionStore } from "@/stores/sessionStore";
import { useTalkStore } from "@/stores/talkStore";
import { useUiStore } from "@/stores/uiStore";

jest.mock("@/features/talk/audio");
jest.mock("@/services/notifications", () => ({ notifyAlert: jest.fn() }));
jest.mock("@/services/realtime/roomChannel", () => ({ sendEvt: jest.fn(), isRoomChannelLive: jest.fn(), activeRoomId: () => "r" }));
jest.mock("expo-speech", () => ({ isSpeakingAsync: jest.fn(async () => false) }));

const io = audio as jest.Mocked<typeof audio>;
const sent = () => jest.mocked(sendEvt).mock.calls.map(([e]) => e);
const said = () => useUiStore.getState().toasts.map((t) => t.title);
const settle = () => jest.advanceTimersByTimeAsync(0);

const DATA = btoa("\0\0\0\x18ftypmp42" + "x".repeat(120));
const clip = (id: string, u = "asha") => ({ k: "talk", u, t: 1, id, ms: 4_000, d: DATA });
let finish: ((how: audio.PlayEnd) => void)[] = [];

beforeEach(async () => {
  jest.useFakeTimers();
  resetTalk();
  jest.clearAllMocks();
  finish = [];
  io.micAccess.mockResolvedValue("granted");
  io.startRecording.mockResolvedValue();
  io.stopRecording.mockResolvedValue(DATA);
  io.discardRecording.mockResolvedValue();
  io.play.mockImplementation(() => new Promise((r) => finish.push(r)));
  io.stopPlaying.mockImplementation(() => finish.pop()?.("stopped"));
  jest.mocked(isRoomChannelLive).mockReturnValue(true);
  useSessionStore.setState({ userId: "me", tripPrefs: DEFAULT_TRIP_PREFS });
  useMembersStore.setState({ members: { me: { name: "Me" }, asha: { name: "Asha" }, ben: { name: "Ben" } } as never });
  useUiStore.setState({ toasts: [] });
  await checkMic();
});
afterEach(() => {
  resetTalk();
  jest.useRealTimers();
});

describe("a message from another phone", () => {
  it("is taken only if it's a short m4a", () => {
    expect(readClip(clip("a"))).toMatchObject({ id: "a", userId: "asha", ms: 4_000 });
    for (const bad of [{ d: "x" }, { d: btoa("y".repeat(200)) }, { d: `${DATA}<` }, { d: DATA + "A".repeat(200_000) }, { ms: 60_000 }, { ms: -1 }, { ms: "4" }, { id: "" }, { id: 7 }]) {
      expect(readClip({ ...clip("a"), ...bad })).toBeNull();
    }
  });

  it("plays one at a time, in order, and offers the last one again for a moment", async () => {
    handleTalkEvt(clip("a"));
    handleTalkEvt(clip("b", "ben"));
    handleTalkEvt(clip("b", "ben"));
    await settle();
    expect(useTalkStore.getState().playing?.id).toBe("a");
    expect(io.play).toHaveBeenCalledTimes(1);
    finish[0]("played");
    await settle();
    expect(useTalkStore.getState().playing?.id).toBe("b");
    finish[1]("played");
    await settle();
    expect(io.play).toHaveBeenCalledTimes(2);
    expect(useTalkStore.getState().last?.id).toBe("b");
    await jest.advanceTimersByTimeAsync(6_000);
    expect(useTalkStore.getState().last).toBeNull();
  });

  it("is ignored from yourself and from people who aren't in the room", async () => {
    handleTalkEvt(clip("a", "me"));
    handleTalkEvt(clip("a", "stranger"));
    await settle();
    expect(io.play).not.toHaveBeenCalled();
  });

  it("waits to be tapped when sound is off or the phone is busy", async () => {
    useSessionStore.setState({ tripPrefs: { ...DEFAULT_TRIP_PREFS, talk: false } });
    handleTalkEvt(clip("a"));
    await settle();
    expect(io.play).not.toHaveBeenCalled();
    expect(useTalkStore.getState().unheard).toHaveLength(1);
    playWaiting();
    await settle();
    finish[0]("blocked");
    await settle();
    expect(useTalkStore.getState()).toMatchObject({ playing: null, unheard: [{ id: "a" }] });
  });

  it("shows who is talking, and stops believing it by itself", async () => {
    handleTalkEvt({ k: "talking", u: "asha", on: true });
    expect(Object.keys(useTalkStore.getState().talking)).toEqual(["asha"]);
    await jest.advanceTimersByTimeAsync(20_000);
    expect(useTalkStore.getState().talking).toEqual({});
  });
});

describe("holding the button", () => {
  it("records while held and sends on letting go", async () => {
    await pressTalk();
    expect(useTalkStore.getState().me.phase).toBe("recording");
    await jest.advanceTimersByTimeAsync(3_000);
    await releaseTalk();
    expect(sent()).toMatchObject([{ k: "talking", on: true }, { k: "talk", u: "me", d: DATA }]);
    expect((sent()[1] as { ms: number }).ms).toBeGreaterThanOrEqual(3_000);
    expect(useTalkStore.getState().me.phase).toBe("idle");
  });

  it("sends by itself after 15 seconds, once", async () => {
    await pressTalk();
    await jest.advanceTimersByTimeAsync(15_100);
    await releaseTalk();
    expect(sent().filter((e) => e.k === "talk")).toHaveLength(1);
  });

  it("throws it away when you slide off, and says how when it was only a tap", async () => {
    await pressTalk();
    await jest.advanceTimersByTimeAsync(3_000);
    setCanceling(true);
    await releaseTalk();
    expect(said()).toEqual([]);
    await pressTalk();
    await jest.advanceTimersByTimeAsync(200);
    await releaseTalk();
    expect(said()).toEqual(["Hold the button while you talk"]);
    expect(sent().some((e) => e.k === "talk")).toBe(false);
    expect(io.discardRecording).toHaveBeenCalledTimes(2);
  });

  it("never leaves the microphone open if you let go while it was opening", async () => {
    let open = () => {};
    io.startRecording.mockReturnValue(new Promise((r) => (open = () => r())));
    const pressing = pressTalk();
    await releaseTalk();
    open();
    await pressing;
    expect(io.discardRecording).toHaveBeenCalled();
    expect(useTalkStore.getState().me.phase).toBe("idle");
    expect(sent()).toEqual([]);
  });

  it("asks for the microphone on letting go, and records nothing before that", async () => {
    io.micAccess.mockResolvedValue("ask");
    io.askForMic.mockResolvedValue("granted");
    await checkMic();
    await pressTalk();
    expect(io.startRecording).not.toHaveBeenCalled();
    await releaseTalk();
    await settle();
    expect(useUiStore.getState().confirm?.title).toBe("Talk to your buds");
    useUiStore.getState().resolveConfirm(true);
    await settle();
    expect(io.askForMic).toHaveBeenCalled();
    await pressTalk();
    expect(useTalkStore.getState().me.phase).toBe("recording");
  });

  it("says so when there's no connection, before or after", async () => {
    jest.mocked(isRoomChannelLive).mockReturnValue(false);
    await pressTalk();
    await releaseTalk();
    expect(io.startRecording).not.toHaveBeenCalled();
    jest.mocked(isRoomChannelLive).mockReturnValue(true);
    await pressTalk();
    await jest.advanceTimersByTimeAsync(2_000);
    jest.mocked(isRoomChannelLive).mockReturnValue(false);
    await releaseTalk();
    expect(said()).toEqual(expect.arrayContaining(["No connection. Try again in a moment", "Couldn't send that. No connection"]));
  });

  it("holds the others' voices until you're done, then plays them", async () => {
    handleTalkEvt(clip("a"));
    await settle();
    await pressTalk();
    await settle();
    expect(io.stopPlaying).toHaveBeenCalled();
    handleTalkEvt(clip("b", "ben"));
    await settle();
    expect(io.play).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(2_000);
    await releaseTalk();
    await settle();
    expect(useTalkStore.getState().playing?.id).toBe("a");
  });

  it("stops when the app goes away", async () => {
    await pressTalk();
    abortTalk();
    await settle();
    expect(io.discardRecording).toHaveBeenCalled();
    expect(sent()).toMatchObject([{ on: true }, { k: "talking", on: false }]);
  });
});
