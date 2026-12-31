// Getting into a room: the scanner says why it can't open, and an invite
// link that failed on a bad connection can be tried again.
import { act, fireEvent, screen } from "@testing-library/react-native";
import { useCameraPermissions } from "expo-camera";
import * as Clipboard from "expo-clipboard";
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
  expect(screen.getByText("Join a trip")).toBeTruthy();
  expect(app.pathname()).toBe("/join");
});

it("an invite link that hit a bad connection can be tried again", async () => {
  const app = await open("/join/ABC234");
  joinRoom.mockResolvedValue(joined("r1"));
  await press("deeplink-join-retry");
  expect(joinRoom).toHaveBeenCalledTimes(2);
  expect(app.pathname()).toBe("/room/r1");
});

it("a share live link joins to watch, never to share", async () => {
  joinRoom.mockResolvedValue(joined("r1"));
  await open("/join/ABC234?watch=1");
  expect(joinRoom).toHaveBeenCalledWith(expect.objectContaining({ role: "spectator" }));
});

it("a pasted share live link joins to watch too", async () => {
  const copied = jest.spyOn(Clipboard, "getStringAsync").mockResolvedValue("Follow along: https://buds-join.vercel.app/join/ABC234?watch=1");
  await open("/join");
  await press("join-paste");
  expect(screen.getByTestId("join-role-spectator").props.accessibilityState).toMatchObject({ selected: true });
  copied.mockRestore();
});

it("doesn't offer a retry when the room has ended", async () => {
  joinRoom.mockResolvedValue({ ok: false, error: "room_ended" });
  await open("/join/ABC234");
  expect(screen.getByText("That trip has ended.")).toBeTruthy();
  expect(screen.queryByTestId("deeplink-join-retry")).toBeNull();
});

it("an invite asks a newcomer's name before joining, and only joins on Join", async () => {
  useSessionStore.setState({ displayName: "" });
  joinRoom.mockResolvedValue(joined("r1"));
  const app = await open("/join/ABC234");
  await act(async () => fireEvent.changeText(screen.getByTestId("deeplink-join-name"), "Ravi"));
  expect(joinRoom).not.toHaveBeenCalled();
  await press("deeplink-join-submit");
  expect(joinRoom).toHaveBeenCalledTimes(1);
  expect(joinRoom).toHaveBeenCalledWith(expect.objectContaining({ displayName: "Ravi" }));
  expect(app.pathname()).toBe("/room/r1");
});

it("typing a code without a name says so instead of joining as nobody", async () => {
  useSessionStore.setState({ displayName: "" });
  await open("/join");
  await act(async () => fireEvent.changeText(screen.getByTestId("join-code"), "ABC234"));
  await press("join-submit");
  expect(screen.getByText(/Add your name/)).toBeTruthy();
  expect(joinRoom).not.toHaveBeenCalled();
});

it("a full room still offers a spectator spot", async () => {
  joinRoom.mockResolvedValue({ ok: false, error: "room_full" });
  await open("/join/ABC234");
  expect(screen.queryByTestId("deeplink-join-retry")).toBeNull();
  joinRoom.mockResolvedValue(joined("r1"));
  await press("deeplink-join-spectator");
  expect(joinRoom).toHaveBeenLastCalledWith(expect.objectContaining({ role: "spectator" }));
});
