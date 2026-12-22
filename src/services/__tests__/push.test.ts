import * as Notifications from "expo-notifications";

import { pushHref, registerForPush, showWhileOpen } from "@/services/push";
import { roomsRpc } from "@/services/rpc/rooms";
import { useRoomStore } from "@/stores/roomStore";
import type { RoomRow } from "@/types/contracts";

jest.mock("expo-constants", () => ({ __esModule: true, default: { expoConfig: { extra: { eas: { projectId: "p" } } } } }));
jest.mock("expo-notifications", () => ({ getPermissionsAsync: jest.fn(), getExpoPushTokenAsync: jest.fn() }));
jest.mock("@/services/rpc/rooms", () => ({
  roomsRpc: { savePushToken: jest.fn(async () => ({ ok: true })), myInvites: jest.fn(async () => ({ ok: true, invites: [] })) },
}));

const ROOM = "11111111-1111-1111-1111-111111111111";
const perms = Notifications.getPermissionsAsync as jest.Mock;
const token = Notifications.getExpoPushTokenAsync as jest.Mock;
const save = roomsRpc.savePushToken as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  perms.mockResolvedValue({ granted: true });
  token.mockResolvedValue({ data: "ExponentPushToken[abcdefghijkl]" });
});

it("saves the address once per identity, and never without permission", async () => {
  perms.mockResolvedValueOnce({ granted: false });
  await registerForPush("a");
  expect(token).not.toHaveBeenCalled();
  await registerForPush("a");
  await registerForPush("a");
  expect(save).toHaveBeenCalledTimes(1);
  await registerForPush("b");
  expect(save).toHaveBeenCalledTimes(2);
});

it("a build without Firebase stays quiet, and a failed save is retried", async () => {
  token.mockRejectedValueOnce(new Error("Default FirebaseApp is not initialized"));
  await expect(registerForPush("c")).resolves.toBeUndefined();
  save.mockResolvedValueOnce({ ok: false, error: "network" });
  await registerForPush("c");
  await registerForPush("c");
  expect(save).toHaveBeenCalledTimes(2);
});

it("routes only the shapes it knows", () => {
  expect(pushHref({ kind: "invite", code: "ABC234" })).toBe("/join/ABC234");
  expect(pushHref({ kind: "sos", room: ROOM })).toBe(`/room/${ROOM}`);
  expect(pushHref({ kind: "invite", code: "../x" })).toBeNull();
  expect(pushHref({ kind: "sos", room: "settings" })).toBeNull();
  expect(pushHref(undefined)).toBeNull();
});

it("doesn't repeat an SOS over the room that already shows it", () => {
  useRoomStore.setState({ room: { id: ROOM } as RoomRow });
  expect(showWhileOpen({ kind: "sos", room: ROOM })).toBe(false);
  expect(showWhileOpen({ kind: "sos", room: "other" })).toBe(true);
  expect(showWhileOpen({ plannedId: "x" })).toBe(true);
});
