// Planned trips ("Later"): a reminder can be turned on afterwards, starting
// keeps the plan until its room exists, and cancelling asks first.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, screen } from "@testing-library/react-native";
import { router } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import { Text } from "react-native";

import CreateChooser from "@/app/create";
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
  "create/index": CreateChooser,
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

describe("reminders the phone may hold back", () => {
  let late: jest.SpyInstance;
  let request: jest.SpyInstance;
  beforeEach(() => {
    late = jest.spyOn(notifications, "remindersMayBeLate").mockResolvedValue(true);
    request = jest.spyOn(notifications, "requestExactReminders").mockResolvedValue(true);
  });
  const make = () => usePlannedStore.getState().plan(plan("x", 0).place, Date.now() + HOUR);
  const answer = async (yes: boolean) => {
    await act(async () => {});
    expect(useUiStore.getState().confirm?.title).toBe("Get reminders on time?");
    await act(async () => useUiStore.getState().resolveConfirm(yes));
  };

  it("offers exact times with the first reminder only, and saves the trip either way", async () => {
    const first = make();
    await answer(false);
    expect((await first)?.notifId).toBe("n1");
    expect(request).not.toHaveBeenCalled();
    expect((await make())?.notifId).toBe("n1");
  });

  it("asks nothing when the phone is already on time", async () => {
    late.mockResolvedValue(false);
    expect((await make())?.notifId).toBe("n1");
    expect(useUiStore.getState().confirm).toBeNull();
  });

  it("sets the waiting reminders again once allowed, not one that went off", async () => {
    const gone = { ...plan("gone", 5 * 60_000, "old-gone"), leadMin: 30 };
    await open("/planned/a", [plan("a", 2 * HOUR, "old-a"), gone, plan("off", 3 * HOUR)]);
    schedule.mockClear();
    request.mockImplementation(async () => (late.mockResolvedValue(false), true));
    await press("planned-on-time");
    expect(schedule).toHaveBeenCalledTimes(1);
    expect(notifications.cancelPlannedReminder).toHaveBeenCalledWith("old-a");
    const notif = Object.fromEntries((usePlannedStore.getState().planned ?? []).map((t) => [t.id, t.notifId]));
    expect(notif).toEqual({ a: "n1", gone: "old-gone", off: null });
  });

  it("changes nothing when you come back without allowing it", async () => {
    request.mockResolvedValue(false);
    await open("/planned/a", [plan("a", 2 * HOUR, "old-a")]);
    await press("planned-on-time");
    expect(schedule).not.toHaveBeenCalled();
    expect(screen.getByTestId("planned-on-time")).toBeTruthy();
  });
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
  expect(app.pathname()).toBe("/create");
  expect(screen.getByText("How are you going?")).toBeTruthy();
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

it("sets a time from the sheet, with an early reminder", async () => {
  await open({ pathname: "/search", params: { when: "later" } }, []);
  // From "Later" the sheet is already up; nothing is saved by opening it.
  expect(screen.getByText("When are you going?")).toBeTruthy();
  const tomorrow = new Date();
  tomorrow.setHours(24, 0, 0, 0);
  await press(`plan-when-day-${tomorrow.getTime()}`);
  await press("plan-when-lead-30");
  await press("plan-when-set");
  await press("plan-recent-0");
  const trip = usePlannedStore.getState().planned?.[0];
  expect(new Date(trip!.atMs).getDate()).toBe(tomorrow.getDate());
  expect(trip!.leadMin).toBe(30);
  expect(schedule).toHaveBeenCalledWith(
    expect.objectContaining({ atMs: trip!.atMs - 30 * 60_000, title: "Corner Cafe in 30 min" }),
  );
});

it("moving a plan keeps its reminder setting", async () => {
  await open("/planned/a", [{ ...plan("a", 5 * HOUR, "n0"), leadMin: 60 }]);
  await press("planned-when");
  await press("planned-when-set");
  expect(usePlannedStore.getState().planned?.[0]).toMatchObject({ notifId: "n1", leadMin: 60 });
  expect(notifications.cancelPlannedReminder).toHaveBeenCalledWith("n0");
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
