import {
  answerNextAsk,
  askArrivalWatch,
  watchAskText,
  watchPlacesFor,
} from "@/features/room/arrivalWatch";
import { handleWatchEvt } from "@/features/room/watchInbound";
import { sendEvt } from "@/services/realtime/roomChannel";
import { useMembersStore } from "@/stores/membersStore";
import { usePlacesStore } from "@/stores/placesStore";
import { useSessionStore } from "@/stores/sessionStore";
import { useUiStore } from "@/stores/uiStore";
import { useWatchStore } from "@/stores/watchStore";
import type { MemberLive } from "@/types/contracts";

jest.mock("@/services/realtime/roomChannel", () => ({ sendEvt: jest.fn() }));
jest.mock("@/services/notifications", () => ({ notifyAlert: jest.fn(async () => {}) }));
jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async () => null),
    setItem: jest.fn(async () => {}),
    removeItem: jest.fn(async () => {}),
  },
}));

const ME = "u-me";
const BUD = "u-bud";
const sendEvtMock = sendEvt as jest.Mock;

function member(userId: string, name: string, pos?: { lat: number; lng: number }): MemberLive {
  return {
    userId,
    memberId: `m-${userId}`,
    name,
    role: "traveler",
    sharing: true,
    arrivedAt: null,
    online: true,
    appState: "fg",
    moving: false,
    ...(pos ? { pos: { ...pos, atMs: 0, source: "tick" as const } } : {}),
  };
}

const titles = () => useUiStore.getState().toasts.map((t) => t.title);

beforeEach(() => {
  jest.clearAllMocks();
  useSessionStore.setState({ userId: ME });
  useMembersStore.setState({
    members: { [ME]: member(ME, "Me", { lat: 1, lng: 2 }), [BUD]: member(BUD, "Asha") },
  });
  usePlacesStore.setState({ saved: { home: { lat: 3, lng: 4, label: "Home" } as never, work: null } });
  useWatchStore.getState().reset();
  useUiStore.setState({ toasts: [], confirm: null });
});

describe("arrival watches", () => {
  it("offers my spot and my saved places", () => {
    expect(watchPlacesFor(ME).map((p) => p.kind)).toEqual(["me", "home"]);
    expect(watchPlacesFor(null).map((p) => p.kind)).toEqual(["home"]);
  });

  it("asks, then turns on when they say yes", () => {
    askArrivalWatch(BUD, { kind: "me", lat: 1, lng: 2 });
    const ask = sendEvtMock.mock.calls[0][0];
    expect(ask).toMatchObject({ k: "watch_ask", u: ME, to: BUD, pk: "me" });
    expect(ask).not.toHaveProperty("la"); // my spot never goes to the room
    expect(useWatchStore.getState().mine[BUD]?.status).toBe("asked");

    handleWatchEvt({ k: "watch_ok", u: BUD, t: 1, to: ME, id: ask.id });
    expect(useWatchStore.getState().mine[BUD]?.status).toBe("on");
    expect(titles()).toContain("Asha said yes");
  });

  it("drops the watch when they say no, and ignores answers for other ids or people", () => {
    askArrivalWatch(BUD, { kind: "home", lat: 3, lng: 4 });
    const { id } = sendEvtMock.mock.calls[0][0];
    handleWatchEvt({ k: "watch_ok", u: BUD, t: 1, to: ME, id: "other" });
    handleWatchEvt({ k: "watch_ok", u: "u-x", t: 1, to: ME, id });
    handleWatchEvt({ k: "watch_ok", u: BUD, t: 1, to: "u-x", id });
    expect(useWatchStore.getState().mine[BUD]?.status).toBe("asked");

    handleWatchEvt({ k: "watch_no", u: BUD, t: 1, to: ME, id });
    expect(useWatchStore.getState().mine[BUD]).toBeUndefined();
    expect(titles()).toContain("Asha didn't share their arrival");
  });

  it("queues an ask addressed to me and answers it", async () => {
    handleWatchEvt({ k: "watch_ask", u: BUD, t: 1, to: ME, id: "w9", pk: "me" });
    handleWatchEvt({ k: "watch_ask", u: BUD, t: 1, to: "u-x", id: "w8", pk: "me" });
    expect(useWatchStore.getState().asks).toEqual([{ id: "w9", fromUserId: BUD, place: "me" }]);

    const answered = answerNextAsk();
    expect(useUiStore.getState().confirm?.title).toBe("Let Asha know?");
    useUiStore.getState().resolveConfirm(true);
    await answered;
    expect(sendEvtMock).toHaveBeenCalledWith(expect.objectContaining({ k: "watch_ok", u: ME, to: BUD, id: "w9" }));
    expect(useWatchStore.getState().asks).toEqual([]);
  });

  it("drops asks with an unknown place kind", () => {
    handleWatchEvt({ k: "watch_ask", u: BUD, t: 1, to: ME, id: "w9", pk: "moon" as never });
    expect(useWatchStore.getState().asks).toEqual([]);
  });

  it("words the question by place", () => {
    expect(watchAskText("me", "Asha").body).toContain("when you get to them");
    expect(watchAskText("home", "Asha").body).toContain("when you reach their home");
  });
});
