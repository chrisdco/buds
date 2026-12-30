// Per-mode create flows: every entry point lands on its mode's own screen,
// each screen sends its own settings, and a place picked on the way is
// carried through. RPCs are mocked; routing is the real expo-router.
import { act, fireEvent, screen } from "@testing-library/react-native";
import { router } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import { Text } from "react-native";

import CreateChooser from "@/app/create";
import ConvoyScreen from "@/app/create/convoy";
import StayTogetherScreen from "@/app/create/group";
import ShareLiveScreen from "@/app/create/live";
import MeetUpScreen from "@/app/create/meet";
import OwnWayScreen from "@/app/create/own-way";
import { createHref } from "@/features/create/flows";
import { placeCreateParams } from "@/lib/tripPresets";
import { roomsRpc } from "@/services/rpc/rooms";
import { usePlacesStore } from "@/stores/placesStore";
import { useSessionStore } from "@/stores/sessionStore";
import { useUiStore } from "@/stores/uiStore";

const ROOM = { id: "r1", code: "ABC123", name: "x", mode: "converge", host_id: "u1" };

const routes = {
  "(tabs)/index": () => <Text>home</Text>,
  "create/index": CreateChooser,
  "create/meet": MeetUpScreen,
  "create/convoy": ConvoyScreen,
  "create/group": StayTogetherScreen,
  "create/own-way": OwnWayScreen,
  "create/live": ShareLiveScreen,
  "room/[id]/index": () => <Text>room map</Text>,
  "room/[id]/invite": () => <Text>invite</Text>,
  search: () => <Text>search</Text>,
};

async function open(href: Parameters<typeof router.push>[0]) {
  const result = await renderRouter(routes, { initialUrl: "/" });
  await act(() => router.push(href));
  return { pathname: () => result.getPathname() };
}

let createRoom: jest.SpyInstance;
let setDestination: jest.SpyInstance;

beforeEach(() => {
  useSessionStore.setState({ displayName: "Asha", primedLocation: true });
  usePlacesStore.setState({
    recents: [{ name: "Corner Cafe", address: "Hill Rd", lat: 19.08, lng: 72.88, atMs: 1 }],
    saved: { home: null, work: null },
    refresh: jest.fn(() => Promise.resolve()),
  } as never);
  useUiStore.setState({ createPick: null, destDraft: null });
  createRoom = jest
    .spyOn(roomsRpc, "createRoom")
    .mockResolvedValue({ ok: true, room: ROOM, member: { id: "m1", user_id: "u1", role: "traveler" } } as never);
  setDestination = jest.spyOn(roomsRpc, "setDestination").mockResolvedValue({ ok: true } as never);
});

afterEach(() => jest.restoreAllMocks());

describe("createHref", () => {
  it("sends each mode to its own screen with the other params", () => {
    expect(createHref({ mode: "leader", name: "Trip" })).toEqual({ pathname: "/create/convoy", params: { name: "Trip" } });
    expect(createHref({ mode: "formation" })).toMatchObject({ pathname: "/create/group" });
    expect(createHref({ mode: "multitrack" })).toMatchObject({ pathname: "/create/own-way" });
    expect(createHref({ mode: "solo" })).toMatchObject({ pathname: "/create/live" });
    expect(createHref()).toBe("/create");
  });
});

it("the chooser lists every trip type and opens the one you pick", async () => {
  const app = await open("/create");
  expect(screen.getByText("What's the plan?")).toBeTruthy();
  for (const m of ["converge", "leader", "formation", "multitrack", "solo"]) {
    expect(screen.getByTestId(`create-mode-${m}`)).toBeTruthy();
  }
  await fireEvent.press(screen.getByTestId("create-mode-formation"));
  expect(app.pathname()).toBe("/create/group");
  expect(screen.getByText("How close should everyone stay?")).toBeTruthy();
});

it("an old /create?mode= link lands on that mode's screen", async () => {
  const app = await open({ pathname: "/create", params: { mode: "leader" } });
  expect(app.pathname()).toBe("/create/convoy");
  expect(screen.getByText("Who's leading?")).toBeTruthy();
});

it("meet up with a place: named after it, pin set on create, arrival radius sent", async () => {
  const app = await open(createHref({ mode: "converge", destLat: "19.1", destLng: "72.9", destLabel: "Phoenix Mall" }));
  expect(screen.getByTestId("create-dest-chosen")).toBeTruthy();
  expect(screen.getByDisplayValue("Phoenix Mall")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("create-arrival-200"));
  await fireEvent.press(screen.getByTestId("create-submit"));
  expect(createRoom).toHaveBeenCalledWith(
    expect.objectContaining({ name: "Phoenix Mall", mode: "converge", settings: { arrival_radius_m: 200 } }),
  );
  expect(setDestination).toHaveBeenCalledWith({ roomId: "r1", lat: 19.1, lng: 72.9, label: "Phoenix Mall", memberId: null });
  expect(useUiStore.getState().destDraft).toBeNull();
  // Lands on the room, which opens the invite once loaded (?invite=1).
  expect(app.pathname()).toBe("/room/r1");
});

describe("a picked place asks how you're going", () => {
  const juhu = { lat: 19.1, lng: 72.8, name: "Juhu Beach" };

  it("starts a meet-up there in one tap, with the place already set", async () => {
    const app = await open(createHref(placeCreateParams(juhu)));
    expect(screen.getByText("How are you going?")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("create-submit"));
    expect(createRoom).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Juhu Beach", mode: "converge", settings: { arrival_radius_m: 75 } }),
    );
    expect(setDestination).toHaveBeenCalledWith(expect.objectContaining({ label: "Juhu Beach", memberId: null }));
    expect(app.pathname()).toBe("/room/r1");
  });

  it("back from the new trip's map is Home, not the old search", async () => {
    const app = await open("/search");
    await act(() => router.push(createHref(placeCreateParams(juhu))));
    await fireEvent.press(screen.getByTestId("create-submit"));
    expect(app.pathname()).toBe("/room/r1");
    await act(() => router.back());
    expect(app.pathname()).toBe("/");
  });

  // The quick start must match what each full form would have sent.
  it.each([
    ["convoy", "leader"],
    ["group", "formation"],
    ["meet", "converge"],
  ])("%s: same settings and end time as its own form", async (slug, mode) => {
    await open(createHref({ mode, ...placeCreateParams(juhu) }));
    await fireEvent.press(screen.getByTestId("create-submit"));
    const form = createRoom.mock.calls[0][0];
    await act(() => router.replace(createHref(placeCreateParams(juhu))));
    await fireEvent.press(screen.getByTestId(`go-${slug}`));
    await fireEvent.press(screen.getByTestId("create-submit"));
    const quick = createRoom.mock.calls[1][0];
    expect({ ...quick, expiresAt: 0 }).toEqual({ ...form, expiresAt: 0 });
    expect(Math.abs(Date.parse(quick.expiresAt) - Date.parse(form.expiresAt))).toBeLessThan(60_000);
  });

  it("Trip details opens the chosen kind's form with the place", async () => {
    const app = await open(createHref(placeCreateParams(juhu)));
    await fireEvent.press(screen.getByTestId("go-convoy"));
    await fireEvent.press(screen.getByTestId("go-details"));
    expect(app.pathname()).toBe("/create/convoy");
    expect(screen.getByTestId("create-dest-chosen")).toBeTruthy();
  });

  it("the rarer kinds are behind More", async () => {
    const app = await open(createHref(placeCreateParams(juhu)));
    expect(screen.queryByTestId("go-own-way")).toBeNull();
    await fireEvent.press(screen.getByTestId("go-more"));
    await fireEvent.press(screen.getByTestId("go-own-way"));
    expect(app.pathname()).toBe("/create/own-way");
  });
});

it("meet up: a recent place is one tap, and the name follows it", async () => {
  await open(createHref({ mode: "converge" }));
  expect(screen.getByDisplayValue("Asha's meetup")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("create-dest-recent-0"));
  expect(screen.getByDisplayValue("Corner Cafe")).toBeTruthy();
  // Your own name for the trip wins over the place.
  await fireEvent.changeText(screen.getByTestId("create-name"), "Coffee");
  await fireEvent.press(screen.getByTestId("create-dest-clear"));
  expect(screen.getByDisplayValue("Coffee")).toBeTruthy();
});

it("a place picked on search comes back into the flow", async () => {
  await open(createHref({ mode: "converge" }));
  await fireEvent.press(screen.getByTestId("create-dest-search"));
  expect(screen.getByText("search")).toBeTruthy();
  useUiStore.getState().setCreatePick({ lat: 1, lng: 2, label: "Stadium" });
  await act(() => router.back());
  expect(screen.getByTestId("create-dest-chosen")).toBeTruthy();
  expect(screen.getByDisplayValue("Stadium")).toBeTruthy();
  expect(useUiStore.getState().createPick).toBeNull();
});

it("convoy sends the gap you picked; the destination is the leader's, set on create", async () => {
  await open(createHref({ mode: "leader", destLat: "19.1", destLng: "72.9", destLabel: "Lonavala" }));
  await fireEvent.press(screen.getByTestId("create-gap-1000"));
  await fireEvent.press(screen.getByTestId("create-submit"));
  expect(createRoom).toHaveBeenCalledWith(
    expect.objectContaining({ mode: "leader", settings: { separation_alert_m: 1000 } }),
  );
  // Leader mode keeps its own destination rules: no direct room pin.
  expect(setDestination).toHaveBeenCalledWith({ roomId: "r1", lat: 19.1, lng: 72.9, label: "Lonavala", memberId: "m1" });
  expect(useUiStore.getState().destDraft).toBeNull();
});

it("stay together sends the spread", async () => {
  await open(createHref({ mode: "formation" }));
  await fireEvent.press(screen.getByTestId("create-spread-500"));
  await fireEvent.press(screen.getByTestId("create-submit"));
  expect(createRoom).toHaveBeenCalledWith(
    expect.objectContaining({ mode: "formation", settings: { formation_radius_m: 500 } }),
  );
});

it("share live: one question, and No limit means no end time", async () => {
  await open(createHref({ mode: "solo" }));
  expect(screen.queryByTestId("create-options")).toBeNull();
  await fireEvent.press(screen.getByTestId("create-live-for-none"));
  await fireEvent.press(screen.getByTestId("create-submit"));
  expect(createRoom).toHaveBeenCalledWith(expect.objectContaining({ mode: "solo", expiresAt: null }));
});

it("share live: without Home there's no Till home, only a way to set it", async () => {
  await open(createHref({ mode: "solo" }));
  expect(screen.queryByTestId("create-live-for-home")).toBeNull();
  expect(screen.getByTestId("create-live-set-home")).toBeTruthy();
});

it("share live till home: your own pin on Home, stops on arrival, 12 h safety", async () => {
  usePlacesStore.setState({ saved: { home: { name: "Flat", address: "", lat: 19.07, lng: 72.87 }, work: null } } as never);
  await open(createHref({ mode: "solo" }));
  await fireEvent.press(screen.getByTestId("create-live-for-home"));
  expect(screen.getByText("Until you're home")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("create-submit"));
  const args = createRoom.mock.calls[0][0];
  expect(args).toMatchObject({ mode: "solo", settings: { stop_on_arrival: true, arrival_radius_m: 100 } });
  expect(args.name).not.toBe("Home");
  expect(Date.parse(args.expiresAt) - Date.now()).toBeGreaterThan(11.9 * 3_600_000);
  expect(setDestination).toHaveBeenCalledWith({ roomId: "r1", lat: 19.07, lng: 72.87, label: "Home", memberId: "m1" });
});

it("options state the defaults and open in place", async () => {
  await open(createHref({ mode: "multitrack" }));
  expect(screen.getByText("Up to 10 sharing · ends in 4h")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("create-options"));
  await fireEvent.press(screen.getByTestId("create-limit-minus"));
  await fireEvent.press(screen.getByTestId("create-duration-12h"));
  await fireEvent.press(screen.getByTestId("create-submit"));
  expect(createRoom).toHaveBeenCalledWith(expect.objectContaining({ mode: "multitrack", travelerLimit: 9 }));
});

it("a failed create says why and stays on the screen", async () => {
  createRoom.mockResolvedValue({ ok: false, error: "network" });
  const app = await open(createHref({ mode: "converge" }));
  await fireEvent.press(screen.getByTestId("create-submit"));
  expect(screen.getByText(/Couldn't reach Buds/)).toBeTruthy();
  expect(app.pathname()).toBe("/create/meet");
});
