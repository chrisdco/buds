// Planned trips ("Later"): a reminder can be turned on afterwards, starting
// keeps the plan until its room exists, and cancelling asks first.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, screen } from "@testing-library/react-native";
import { router } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import { Text } from "react-native";

import MeetUpScreen from "@/app/create/meet";
import PlannedTripScreen from "@/app/planned/[id]";
import SearchScreen from "@/app/search";
import type { PlannedTrip } from "@/lib/planned";
import * as notifications from "@/services/notifications";
import { roomsRpc } from "@/services/rpc/rooms";
import { usePlacesStore } from "@/stores/placesStore";
import { usePlannedStore } from "@/stores/plannedStore";
import { useSessionStore } from "@/stores/sessionStore";
import { useUiStore } from "@/stores/uiStore";

const HOUR = 3_600_000;
const plan = (id: string, inMs: number, notifId: string | null = null): PlannedTrip => ({
  id,
  place: { name: `Place ${id}`, address: "", lat: 19.1, lng: 72.9 },
  atMs: Date.now() + inMs,
  notifId,
});

const routes = {
  index: () => <Text>home</Text>,
  "planned/[id]": PlannedTripScreen,
  "create/meet": MeetUpScreen,
  "room/[id]/index": () => <Text>room map</Text>,
  search: SearchScreen,
};

async function open(href: Parameters<typeof router.push>[0], plans: PlannedTrip[]) {
  await AsyncStorage.setItem("buds.plannedTrips", JSON.stringify(plans));
  await usePlannedStore.getState().refresh();
  const result = await renderRouter(routes, { initialUrl: "/" });
  await act(async () => router.push(href));
  return { pathname: () => result.getPathname() };
}

const ids = () => usePlannedStore.getState().planned?.map((t) => t.id);
const press = (testID: string) => act(async () => fireEvent.press(screen.getByTestId(testID)));

let allowed: jest.SpyInstance;
let schedule: jest.SpyInstance;

beforeEach(async () => {
  await AsyncStorage.clear();
  useSessionStore.setState({ displayName: "Asha", primedNotifications: true });
  usePlacesStore.setState({
    recents: [{ name: "Corner Cafe", address: "", lat: 19.08, lng: 72.88, atMs: 1 }],
    saved: { home: null, work: null },
  });
  useUiStore.setState({ confirm: null, createPick: null });
  allowed = jest.spyOn(notifications, "ensureNotificationPermission").mockResolvedValue(true);
  schedule = jest.spyOn(notifications, "schedulePlannedReminder").mockResolvedValue("n1");
  jest.spyOn(notifications, "cancelPlannedReminder").mockResolvedValue();
});

afterEach(() => jest.restoreAllMocks());

it("lists the next trip first, whatever order they were planned in", async () => {
  await open("/", [plan("late", 5 * HOUR), plan("soon", HOUR)]);
  expect(ids()).toEqual(["soon", "late"]);
});

it("turns on a reminder that was off", async () => {
  await open("/planned/a", [plan("a", 2 * HOUR)]);
  await press("planned-reminder");
  expect(schedule).toHaveBeenCalledWith(expect.objectContaining({ plannedId: "a" }));
  expect(usePlannedStore.getState().planned?.[0].notifId).toBe("n1");
  expect(screen.getByText("On")).toBeTruthy();
});

it("offers the phone's settings when it blocks notifications", async () => {
  allowed.mockResolvedValue(false);
  await open("/planned/a", [plan("a", 2 * HOUR)]);
  await press("planned-reminder");
  expect(useUiStore.getState().confirm?.confirmLabel).toBe("Open phone settings");
  expect(schedule).not.toHaveBeenCalled();
  await act(async () => useUiStore.getState().resolveConfirm(false));
});

it("Start now keeps the plan until the room exists", async () => {
  const create = jest.spyOn(roomsRpc, "createRoom").mockResolvedValue({ ok: false, error: "network" } as never);
  jest.spyOn(roomsRpc, "setDestination").mockResolvedValue({ ok: true } as never);
  const app = await open("/planned/a", [plan("a", 2 * HOUR, "n1")]);
  await press("planned-start");
  expect(app.pathname()).toBe("/create/meet");
  await press("create-submit");
  expect(ids()).toEqual(["a"]);

  create.mockResolvedValue({
    ok: true,
    room: { id: "r1", code: "ABC123", name: "x", mode: "converge", host_id: "u1" },
    member: { id: "m1", user_id: "u1", role: "traveler" },
  } as never);
  await press("create-submit");
  expect(app.pathname()).toBe("/room/r1");
  expect(ids()).toEqual([]);
  expect(notifications.cancelPlannedReminder).toHaveBeenCalledWith("n1");
});

it("asks before cancelling a plan", async () => {
  const app = await open("/planned/a", [plan("a", 2 * HOUR)]);
  await press("planned-cancel");
  await act(async () => useUiStore.getState().resolveConfirm(false));
  expect(ids()).toEqual(["a"]);
  await press("planned-cancel");
  await act(async () => useUiStore.getState().resolveConfirm(true));
  expect(ids()).toEqual([]);
  expect(app.pathname()).toBe("/");
});

it("says so at five plans instead of dropping the oldest", async () => {
  const five = ["a", "b", "c", "d", "e"].map((id, i) => plan(id, (i + 1) * HOUR));
  const app = await open({ pathname: "/search", params: { when: "later" } }, five);
  await press("plan-recent-0");
  expect(useUiStore.getState().confirm?.title).toBe("You have 5 trips planned");
  await act(async () => useUiStore.getState().resolveConfirm(true));
  expect(ids()).toEqual(["a", "b", "c", "d", "e"]);
  expect(app.pathname()).toBe("/search");
});

it("saving Home asks only for the place", async () => {
  await open({ pathname: "/search", params: { save: "home" } }, []);
  expect(screen.getByText("Save Home")).toBeTruthy();
  expect(screen.queryByTestId("plan-when")).toBeNull();
  expect(screen.queryByTestId("plan-map")).toBeNull();
});
