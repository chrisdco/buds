// The room map with real stores and a stand-in map: the ways to see people
// (faces, vehicles, ride along), the ready check and the text-message way out.
import { act, fireEvent, screen } from "@testing-library/react-native";
import { renderRouter } from "expo-router/testing-library";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { Linking, Text } from "react-native";

import RoomScreen from "@/app/room/[id]/index";
import ReadyScreen from "@/app/room/[id]/ready";
import { useVariantsStore } from "@/lib/variants";
import { useMembersStore } from "@/stores/membersStore";
import { useRoomStore } from "@/stores/roomStore";
import { useRouteStore } from "@/stores/routeStore";
import { useSessionStore } from "@/stores/sessionStore";
import { useUiStore } from "@/stores/uiStore";
import type { MemberRow, RoomRow } from "@/types/contracts";

jest.mock("@/services/location/permissions", () => ({ hasLocationPermission: async () => true }));

const row = (id: string, name: string, over: Partial<MemberRow> = {}): MemberRow => ({
  id: `m-${id}`,
  room_id: "r1",
  user_id: id,
  display_name: name,
  role: "traveler",
  sharing: true,
  arrived_at: null,
  last_lat: 19.05,
  last_lng: 72.85,
  last_heading: 90,
  last_speed: 12,
  last_seen_at: new Date().toISOString(),
  joined_at: new Date().toISOString(),
  left_at: null,
  kicked: false,
  ...over,
});
const room: RoomRow = {
  id: "r1",
  code: "ABC234",
  name: "Goa run",
  mode: "converge",
  host_id: "u1",
  leader_id: null,
  traveler_limit: 10,
  locked: false,
  status: "active",
  settings: {},
  expires_at: null,
  created_at: new Date().toISOString(),
  ended_at: null,
};
const seen = { v: 1, role: "traveler", sharing: true, appState: "fg", dev: "d", risk: false } as const;

async function open() {
  useSessionStore.setState({ ready: true, userId: "u1", displayName: "Me" });
  useRoomStore.setState({ room, connection: "connected", connectionSince: Date.now() } as never);
  useMembersStore.getState().syncPresence({
    u1: [{ ...seen, name: "Me" }],
    u2: [{ ...seen, name: "Asha", go: "two", risk: true }],
    u3: [{ ...seen, name: "Bo", go: "walk" }],
  });
  useMembersStore.getState().applySnapshot([row("u1", "Me"), row("u2", "Asha"), row("u3", "Bo")]);
  const app = await renderRouter(
    { index: () => <Text>home</Text>, "room/[id]/index": () => (
        <GestureHandlerRootView>
          <RoomScreen />
        </GestureHandlerRootView>
      ), "room/[id]/ready": ReadyScreen },
    { initialUrl: "/room/r1" },
  );
  await act(async () => {});
  return app;
}

afterEach(async () => {
  await act(async () => {
    useMembersStore.getState().reset();
    useRouteStore.getState().reset();
    useUiStore.getState().reset();
    useVariantsStore.setState({ chosen: {} });
  });
});

it("rides along with a bud, and gives the whole map back", async () => {
  await open();
  await act(async () => useVariantsStore.setState({ chosen: { mapPeople: "vehicles" } }));
  expect(screen.getByTestId("marker-u2")).toBeTruthy();
  // As vehicles you're drawn too, in place of the blue dot.
  expect(screen.getByTestId("marker-u1")).toBeTruthy();
  await act(async () => useUiStore.getState().setRideWith("u2"));
  expect(screen.getByText("Riding along with")).toBeTruthy();
  await act(async () => fireEvent.press(screen.getByTestId("ride-bar")));
  expect(useUiStore.getState().rideWith).toBeNull();
});

it("stops riding along when they arrive", async () => {
  await open();
  await act(async () => useUiStore.getState().setRideWith("u2"));
  await act(async () => useMembersStore.getState().applyMemberRow(row("u2", "Asha", { arrived_at: new Date().toISOString() })));
  expect(useUiStore.getState().rideWith).toBeNull();
});

it("says who may drop off before leaving, and leads to the list", async () => {
  const app = await open();
  expect(screen.getByText("2 of 3 sharing without a problem")).toBeTruthy();
  await act(async () => fireEvent.press(screen.getByTestId("room-ready")));
  expect(app.getPathname()).toBe("/room/r1/ready");
  expect(screen.getByText("Their phone may pause Buds in a pocket")).toBeTruthy();
});

it("offline, the list doesn't claim anyone is set", async () => {
  await open();
  await act(async () => fireEvent.press(screen.getByTestId("room-ready")));
  await act(async () => useRoomStore.setState({ connection: "reconnecting", connectionSince: Date.now() } as never));
  expect(screen.getAllByText("You're offline").length).toBeGreaterThan(0);
  expect(screen.queryByText("Sharing live")).toBeNull();
  expect(screen.queryByText("Everyone is set")).toBeNull();
});

it("offers a text message once there has been no internet for a minute", async () => {
  const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
  await open();
  await act(async () => useRoomStore.setState({ connection: "reconnecting", connectionSince: Date.now() - 90_000 } as never));
  await act(async () => fireEvent.press(screen.getByTestId("conn-banner")));
  expect(openURL).toHaveBeenCalledWith(expect.stringMatching(/^sms:.*19\.05000/));
  openURL.mockRestore();
});
