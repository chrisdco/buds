import AsyncStorage from "@react-native-async-storage/async-storage";

import { forgetAway, GAP_MS, makerTip, markAway, noteFix, takeGap } from "@/services/location/sharingGap";

jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);

const MIN = 60_000;
const T = 1_800_000_000_000;

beforeEach(async () => {
  forgetAway();
  await AsyncStorage.clear();
});

it("says nothing when fixes kept coming", async () => {
  markAway("r", T);
  for (let m = 1; m <= 20; m++) noteFix(T + m * MIN);
  expect(await takeGap("r", T + 20 * MIN + 5000)).toBeNull();
});

it("finds a silence in the middle, even if unlocking woke the phone up", async () => {
  markAway("r", T);
  noteFix(T + MIN);
  noteFix(T + 9 * MIN);
  expect(await takeGap("r", T + 9 * MIN + 1000)).toBe(8 * MIN);
  // Reported once.
  expect(await takeGap("r", T + 30 * MIN)).toBeNull();
});

it("still knows after the phone closed Buds", async () => {
  await AsyncStorage.setItem("buds.sharingAway", JSON.stringify({ roomId: "r", lastMs: T, longestMs: 0 }));
  expect(await takeGap("r", T + 12 * MIN)).toBe(12 * MIN);
});

it("ignores other rooms, short gaps, trips from yesterday and leaving", async () => {
  markAway("other", T);
  expect(await takeGap("r", T + 10 * MIN)).toBeNull();
  markAway("r", T);
  expect(await takeGap("r", T + GAP_MS - 1)).toBeNull();
  markAway("r", T);
  expect(await takeGap("r", T + 24 * 60 * MIN)).toBeNull();
  markAway("r", T);
  forgetAway();
  expect(await takeGap("r", T + 10 * MIN)).toBeNull();
});

it("has a tip for the strict makers only", () => {
  expect(makerTip("Xiaomi POCO")).toMatch(/Autostart/);
  expect(makerTip("samsung")).toMatch(/Unrestricted/);
  expect(makerTip("Google google")).toBeNull();
  expect(makerTip(null)).toBeNull();
});
