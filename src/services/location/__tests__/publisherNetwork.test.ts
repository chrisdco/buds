import { disposePublisher, getPublisher } from "@/services/location/publisher";
import { useMembersStore } from "@/stores/membersStore";
import { useRoomStore } from "@/stores/roomStore";
import { useSessionStore } from "@/stores/sessionStore";
import type { MemberLive } from "@/types/contracts";

const mockSendLoc = jest.fn();
let mockLive = true;
jest.mock("@/services/realtime/roomChannel", () => ({
  isRoomChannelLive: () => mockLive,
  sendLoc: (t: unknown) => mockSendLoc(t),
  setReconnectedHook: jest.fn(),
}));
const mockUpdateLastSeen = jest.fn();
jest.mock("@/services/rpc/rooms", () => ({
  roomsRpc: { updateLastSeen: (a: unknown) => mockUpdateLastSeen(a) },
}));
// The sending throttle is the one that knows about watchers; the other paints.
let mockSend = true;
jest.mock("@/services/location/throttle", () => ({
  createSendThrottle: (o: { hasWatchers?: unknown }) => () => ({ send: o.hasWatchers ? mockSend : true, moving: true }),
}));
jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async () => null),
    setItem: jest.fn(async () => {}),
    removeItem: jest.fn(async () => {}),
  },
}));
jest.mock("@/services/location/jitterFilter", () => ({
  createJitterFilter: () => (f: unknown) => f,
}));


// Registered once when the publisher module loads (before this file's lets run).
const reconnected = () =>
  (jest.requireMock("@/services/realtime/roomChannel").setReconnectedHook as jest.Mock).mock.calls[0][0]();

const fix = (lat: number) => ({ lat, lng: 77.6, accuracy: 5, atMs: Date.now() });
const flush = () => new Promise((r) => setImmediate(r));

beforeEach(() => {
  jest.useFakeTimers({ doNotFake: ["setImmediate"] });
  jest.setSystemTime(1_000_000);
  mockSendLoc.mockClear();
  mockUpdateLastSeen.mockReset();
  mockLive = true;
  mockSend = true;
  disposePublisher();
  useRoomStore.getState().reset();
  useSessionStore.setState({ userId: "me" });
});
afterEach(() => jest.useRealTimers());

it("re-sends the latest position when the connection comes back", () => {
  mockUpdateLastSeen.mockResolvedValue({ ok: true });
  const p = getPublisher("r1", { isBackground: () => false })!;
  p.publish(fix(12.9));
  p.publish(fix(12.91));
  mockSendLoc.mockClear();
  reconnected();
  expect(mockSendLoc).toHaveBeenCalledTimes(1);
  expect(mockSendLoc.mock.calls[0][0].la).toBeCloseTo(12.91);
  expect(useRoomStore.getState().lastSentAtMs).toBe(1_000_000);
});

it("does not re-send a position older than two minutes", () => {
  mockUpdateLastSeen.mockResolvedValue({ ok: true });
  const p = getPublisher("r1", { isBackground: () => false })!;
  p.publish(fix(12.9));
  mockSendLoc.mockClear();
  jest.setSystemTime(1_000_000 + 3 * 60_000);
  reconnected();
  expect(mockSendLoc).not.toHaveBeenCalled();
});

it("saves the position more often when there is no live connection", async () => {
  mockUpdateLastSeen.mockResolvedValue({ ok: true });
  const p = getPublisher("r1", { isBackground: () => true })!;
  const at = async (ms: number, lat: number) => {
    jest.setSystemTime(1_000_000 + ms);
    p.publish(fix(lat));
    await flush();
  };
  await at(0, 12.9);
  await at(25_000, 12.91);
  expect(mockUpdateLastSeen).toHaveBeenCalledTimes(1); // live: once a minute
  mockLive = false;
  await at(30_000, 12.92);
  expect(mockUpdateLastSeen).toHaveBeenCalledTimes(2);
  await at(45_000, 12.93);
  expect(mockUpdateLastSeen).toHaveBeenCalledTimes(2);
  await at(51_000, 12.94);
  expect(mockUpdateLastSeen).toHaveBeenCalledTimes(3);
});

it("waits before retrying a failed last_seen write instead of hammering", async () => {
  mockLive = false;
  mockUpdateLastSeen.mockRejectedValue(new Error("offline"));
  const p = getPublisher("r1", { isBackground: () => true })!;
  p.publish(fix(12.9));
  await flush();
  expect(mockUpdateLastSeen).toHaveBeenCalledTimes(1);
  jest.setSystemTime(1_000_000 + 5_000);
  p.publish(fix(12.91));
  await flush();
  expect(mockUpdateLastSeen).toHaveBeenCalledTimes(1);
  jest.setSystemTime(1_000_000 + 16_000);
  p.publish(fix(12.92));
  await flush();
  expect(mockUpdateLastSeen).toHaveBeenCalledTimes(2);
  expect(useRoomStore.getState().lastSentAtMs).toBeNull();
});

const meOnTrip = (sharing = true) =>
  useMembersStore.setState({
    members: { me: { userId: "me", memberId: "m", name: "Me", role: "traveler", sharing, arrivedAt: null, online: true, moving: false, pos: null } as unknown as MemberLive },
  });

it("moves your own dot even when nothing needs sending", () => {
  mockSend = false;
  meOnTrip();
  let bg = false;
  const p = getPublisher("r1", { isBackground: () => bg })!;
  expect(p.publish(fix(12.9))).toBe(false);
  expect(mockSendLoc).not.toHaveBeenCalled();
  expect(useMembersStore.getState().members.me.pos?.lat).toBeCloseTo(12.9);
  bg = true;
  p.publish(fix(12.95));
  expect(useMembersStore.getState().members.me.pos?.lat).toBeCloseTo(12.9);
});

it("doesn't take a pause for being removed", async () => {
  mockLive = false;
  meOnTrip();
  let answer!: (r: unknown) => void;
  mockUpdateLastSeen.mockReturnValue(new Promise((r) => (answer = r)));
  const onLeaseLost = jest.fn();
  const p = getPublisher("r1", { isBackground: () => true, onLeaseLost })!;
  p.publish(fix(12.9));
  meOnTrip(false); // paused while the save was on its way
  answer({ ok: false, error: "not_member" });
  await flush();
  expect(onLeaseLost).not.toHaveBeenCalled();
});

it("stops when the server says you're off the trip", async () => {
  mockLive = false;
  meOnTrip();
  mockUpdateLastSeen.mockResolvedValue({ ok: false, error: "not_member" });
  const onLeaseLost = jest.fn();
  getPublisher("r1", { isBackground: () => true, onLeaseLost })!.publish(fix(12.9));
  await flush();
  expect(onLeaseLost).toHaveBeenCalledTimes(1);
});

it("a save that never answers doesn't block the next one for good", () => {
  mockLive = false;
  mockUpdateLastSeen.mockReturnValue(new Promise(() => {}));
  const p = getPublisher("r1", { isBackground: () => true })!;
  p.publish(fix(12.9));
  jest.setSystemTime(1_000_000 + 30_000);
  p.publish(fix(12.91));
  expect(mockUpdateLastSeen).toHaveBeenCalledTimes(1);
  jest.setSystemTime(1_000_000 + 46_000);
  p.publish(fix(12.92));
  expect(mockUpdateLastSeen).toHaveBeenCalledTimes(2);
});
