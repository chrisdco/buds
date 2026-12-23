// Getting into a room: the scanner says why it can't open, and an invite
// link that failed on a bad connection can be tried again.
import { act, fireEvent, screen } from "@testing-library/react-native";
import { useCameraPermissions } from "expo-camera";
import { router } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import { BackHandler, Text } from "react-native";

import JoinRoomScreen from "@/app/join";
import DeepLinkJoinScreen from "@/app/join/[code]";
import { roomsRpc } from "@/services/rpc/rooms";
import { useSessionStore } from "@/stores/sessionStore";

jest.mock("expo-camera", () => ({ CameraView: () => null, useCameraPermissions: jest.fn() }));

const routes = {
  index: () => <Text>home</Text>,
  "join/index": JoinRoomScreen,
  "join/[code]": DeepLinkJoinScreen,
  "room/[id]/index": () => <Text>room map</Text>,
};

async function open(href: Parameters<typeof router.push>[0]) {
  const result = await renderRouter(routes, { initialUrl: "/" });
  await act(async () => router.push(href));
  return { pathname: () => result.getPathname() };
}

const press = (testID: string) => act(async () => fireEvent.press(screen.getByTestId(testID)));
const camera = (granted: boolean, canAskAgain = true) =>
  jest
    .mocked(useCameraPermissions)
    .mockReturnValue([{ granted }, async () => ({ granted, canAskAgain })] as never);
const joined = (id: string) =>
  ({ ok: true, room: { id, code: "ABC234", name: "x" }, member: { id: "m1", user_id: "u1", role: "traveler" } }) as never;

let joinRoom: jest.SpyInstance;

beforeEach(() => {
  camera(true);
  useSessionStore.setState({ ready: true, userId: "u1", displayName: "Asha" });
  joinRoom = jest.spyOn(roomsRpc, "joinRoom").mockResolvedValue({ ok: false, error: "network" } as never);
});

afterEach(() => jest.restoreAllMocks());

it("says the camera is needed, and links to settings once it's blocked", async () => {
  camera(false);
  await open("/join");
  await press("join-scan");
  expect(screen.getByTestId("join-camera-denied")).toBeTruthy();
  expect(screen.queryByText("Open phone settings")).toBeNull();

  camera(false, false);
  await act(async () => fireEvent.changeText(screen.getByTestId("join-code"), "A"));
  await press("join-scan");
  expect(screen.getByText("Open phone settings")).toBeTruthy();
});

it("Android back closes the scanner, not the screen", async () => {
  const handlers: (() => boolean | null | undefined)[] = [];
  jest.spyOn(BackHandler, "addEventListener").mockImplementation((_event, fn) => {
    handlers.push(fn as never);
    return { remove: () => {} };
  });
  const app = await open("/join");
  await press("join-scan");
  expect(screen.getByText("Scan invite")).toBeTruthy();
  let handled: unknown;
  await act(async () => {
    handled = handlers[handlers.length - 1]();
  });
  expect(handled).toBe(true);
  expect(screen.getByText("Join a room")).toBeTruthy();
  expect(app.pathname()).toBe("/join");
});

it("an invite link that hit a bad connection can be tried again", async () => {
  const app = await open("/join/ABC234");
  joinRoom.mockResolvedValue(joined("r1"));
  await press("deeplink-join-retry");
  expect(joinRoom).toHaveBeenCalledTimes(2);
  expect(app.pathname()).toBe("/room/r1");
});

it("doesn't offer a retry when the room has ended", async () => {
  joinRoom.mockResolvedValue({ ok: false, error: "room_ended" });
  await open("/join/ABC234");
  expect(screen.getByText("That room has ended.")).toBeTruthy();
  expect(screen.queryByTestId("deeplink-join-retry")).toBeNull();
});

it("a full room still offers a spectator spot", async () => {
  joinRoom.mockResolvedValue({ ok: false, error: "room_full" });
  await open("/join/ABC234");
  expect(screen.queryByTestId("deeplink-join-retry")).toBeNull();
  joinRoom.mockResolvedValue(joined("r1"));
  await press("deeplink-join-spectator");
  expect(joinRoom).toHaveBeenLastCalledWith(expect.objectContaining({ role: "spectator" }));
});
