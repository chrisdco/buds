// Asking Android not to pause Buds: once, before anything goes wrong, and
// again only when the phone really did go quiet.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { AppState, Platform } from "react-native";

import { checkSharingGap, offerKeepRunning } from "@/features/room/sharingGapPrompt";
import { restartBackgroundUpdates } from "@/services/location/backgroundTask";
import { isPausedByBattery, requestBatteryOptimizationExemption } from "@/services/location/battery";
import { markAway } from "@/services/location/sharingGap";
import { useUiStore } from "@/stores/uiStore";

jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);
jest.mock("@/services/location/backgroundTask", () => ({ restartBackgroundUpdates: jest.fn(async () => {}) }));
jest.mock("@/services/location/battery", () => ({
  isPausedByBattery: jest.fn(async () => true),
  requestBatteryOptimizationExemption: jest.fn(async () => {}),
}));

const ask = jest.fn(async (_c: { title: string }) => true);

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  jest.mocked(isPausedByBattery).mockResolvedValue(true);
  Object.defineProperty(Platform, "OS", { value: "android", configurable: true });
  Object.defineProperty(AppState, "currentState", { value: "active", configurable: true });
  useUiStore.setState({ confirm: null, requestConfirm: ask as never });
});

it("asks once ever, then opens Android's own question", async () => {
  await offerKeepRunning();
  await offerKeepRunning();
  expect(ask).toHaveBeenCalledTimes(1);
  expect(requestBatteryOptimizationExemption).toHaveBeenCalledTimes(1);
});

it("stays quiet when Android already lets Buds run", async () => {
  jest.mocked(isPausedByBattery).mockResolvedValue(false);
  await offerKeepRunning();
  expect(ask).not.toHaveBeenCalled();
});

it("waits its turn behind another question", async () => {
  useUiStore.setState({ confirm: {} as never });
  await offerKeepRunning();
  expect(ask).not.toHaveBeenCalled();
  useUiStore.setState({ confirm: null });
  await offerKeepRunning();
  expect(ask).toHaveBeenCalledTimes(1);
});

it("after a real silence it restarts sharing and says how long", async () => {
  markAway("r1", Date.now() - 8 * 60_000);
  expect(await checkSharingGap("r1")).toBe(true);
  expect(restartBackgroundUpdates).toHaveBeenCalledTimes(1);
  expect(ask.mock.calls[0][0].title).toBe("Your buds lost you for 8 min");
  // Already asked: no second question on the same trip.
  await offerKeepRunning();
  expect(ask).toHaveBeenCalledTimes(1);
});

it("a short time away changes nothing", async () => {
  markAway("r2", Date.now() - 60_000);
  expect(await checkSharingGap("r2")).toBe(false);
  expect(restartBackgroundUpdates).not.toHaveBeenCalled();
});
