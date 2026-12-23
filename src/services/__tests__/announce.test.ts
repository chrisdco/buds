import * as Speech from "expo-speech";
import { AppState } from "react-native";

import { announce } from "@/services/announce";
import { notifyAlert } from "@/services/notifications";
import { speakAlert, spokenText } from "@/services/voice";
import { DEFAULT_TRIP_PREFS, useSessionStore } from "@/stores/sessionStore";
import { useTalkStore } from "@/stores/talkStore";
import { useUiStore } from "@/stores/uiStore";

jest.mock("expo-speech", () => ({ speak: jest.fn(), stop: jest.fn(async () => {}) }));
jest.mock("@/services/notifications", () => ({ notifyAlert: jest.fn(async () => {}) }));

const speak = Speech.speak as jest.Mock;
const notify = notifyAlert as jest.Mock;
const ON = { arrivals: true, separation: true, detours: true, reconnections: true };
const detour = { id: "evt-dev-u1-5", severity: "info" as const, title: "Asha took a detour" };

function appState(state: "active" | "background") {
  Object.defineProperty(AppState, "currentState", { value: state, configurable: true });
}

beforeEach(() => {
  jest.clearAllMocks();
  appState("active");
  useUiStore.setState({ toasts: [] });
  useSessionStore.setState({ notifyPrefs: ON, tripPrefs: { ...DEFAULT_TRIP_PREFS, voice: true } });
});

it("toasts on screen, notifies in the background", () => {
  announce(detour);
  expect(useUiStore.getState().toasts.map((t) => t.title)).toEqual(["Asha took a detour"]);
  expect(notify).not.toHaveBeenCalled();
  appState("background");
  announce(detour);
  expect(notify).toHaveBeenCalledWith(detour);
  expect(speak).toHaveBeenCalledTimes(2);
});

it("a switched-off kind neither notifies nor speaks, but still toasts", () => {
  useSessionStore.setState({ notifyPrefs: { ...ON, detours: false } });
  announce(detour);
  appState("background");
  announce(detour);
  expect(useUiStore.getState().toasts).toHaveLength(1);
  expect(notify).not.toHaveBeenCalled();
  expect(speak).not.toHaveBeenCalled();
});

it("is silent unless the voice is on", () => {
  useSessionStore.setState({ tripPrefs: DEFAULT_TRIP_PREFS });
  announce(detour);
  expect(speak).not.toHaveBeenCalled();
});

it("an SOS cuts in; symbols aren't read out", () => {
  speakAlert({ id: "sos-u1-1", severity: "warn", title: "SOS — Asha needs help" });
  expect(Speech.stop).toHaveBeenCalled();
  expect(speak).toHaveBeenCalledWith("SOS. Asha needs help");
  expect(spokenText({ title: "Rohan: Running late · 20 min 🚗" })).toBe("Rohan: Running late, 20 min");
});

it("waits for a bud's voice or your own recording, but an SOS doesn't", () => {
  useTalkStore.setState({ me: { phase: "recording", startedAtMs: 1 } });
  announce(detour);
  expect(speak).not.toHaveBeenCalled();
  speakAlert({ id: "sos-u1-1", severity: "warn", title: "SOS" });
  expect(speak).toHaveBeenCalledTimes(1);
  useTalkStore.setState({ me: { phase: "idle" } });
  expect(speak).toHaveBeenLastCalledWith("Asha took a detour");
  useTalkStore.setState({ talking: { u: 1 } });
  expect(speak).toHaveBeenCalledTimes(2);
});
