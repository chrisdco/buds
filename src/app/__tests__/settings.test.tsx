// Profile and Settings: every row leads somewhere, and the switches write
// the preference they name. Routing is the real expo-router.
import { act, fireEvent, screen } from "@testing-library/react-native";
import * as Notifications from "expo-notifications";
import { router } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import { Text } from "react-native";

import EditProfileScreen from "@/app/edit-profile";
import SettingsScreen from "@/app/settings";
import AppearanceScreen from "@/app/settings/appearance";
import HelpScreen from "@/app/settings/help";
import NotificationsScreen from "@/app/settings/notifications";
import PrivacyScreen from "@/app/settings/privacy";
import { notifySummary } from "@/events/notifyPrefs";
import { useSessionStore } from "@/stores/sessionStore";
import { useThemeStore } from "@/stores/themeStore";

jest.mock("expo-notifications", () => ({ getPermissionsAsync: jest.fn(), setNotificationHandler: () => {} }));
jest.mock("expo-alternate-app-icons", () => ({ supportsAlternateIcons: false }));

const routes = {
  index: () => <Text>home</Text>,
  "edit-profile": EditProfileScreen,
  "settings/index": SettingsScreen,
  "settings/appearance": AppearanceScreen,
  "settings/notifications": NotificationsScreen,
  "settings/privacy": PrivacyScreen,
  "settings/help": HelpScreen,
};

const ALL_ON = { arrivals: true, separation: true, detours: true, reconnections: true };

async function open(href: Parameters<typeof router.push>[0]) {
  await renderRouter(routes, { initialUrl: "/" });
  await act(async () => router.push(href));
}

function allow(granted: boolean) {
  jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue({ granted } as never);
}

beforeEach(() => {
  allow(true);
  useSessionStore.setState({ displayName: "Asha", avatar: null, units: "km", focusShowsMe: true, notifyPrefs: ALL_ON });
  useThemeStore.setState({ pref: "dark" });
});

afterEach(() => jest.restoreAllMocks());

it.each([
  ["appearance", "profile-theme-dark"],
  ["notifications", "app-settings-notify-arrivals"],
  ["privacy", "profile-wipe"],
  ["help", "help-0"],
])("opens %s from Settings", async (page, landmark) => {
  await open("/settings");
  expect(screen.queryByTestId(landmark)).toBeNull();
  await act(async () => fireEvent.press(screen.getByTestId(`settings-${page}`)));
  expect(screen.getByTestId(landmark)).toBeTruthy();
});

it("changes units and Focus on the page itself", async () => {
  await open("/settings");
  await act(async () => fireEvent.press(screen.getByTestId("profile-units-mi")));
  await act(async () => fireEvent.press(screen.getByTestId("profile-focus-me")));
  expect(useSessionStore.getState()).toMatchObject({ units: "mi", focusShowsMe: false });
});

it("says how many alerts are on, and when the phone blocks them", async () => {
  expect(notifySummary(ALL_ON)).toBe("On");
  expect(notifySummary({ ...ALL_ON, detours: false })).toBe("3 of 4");
  expect(notifySummary({ arrivals: false, separation: false, detours: false, reconnections: false })).toBe("Off");
  allow(false);
  await open("/settings");
  expect(await screen.findByText("Blocked")).toBeTruthy();
});

it("offers the phone's settings only when it blocks notifications", async () => {
  await open("/settings/notifications");
  expect(screen.queryByTestId("notifications-blocked")).toBeNull();
  await act(async () => fireEvent.press(screen.getByTestId("app-settings-notify-detours")));
  expect(useSessionStore.getState().notifyPrefs).toEqual({ ...ALL_ON, detours: false });
});

it("saves name and face as you pick them", async () => {
  await open("/edit-profile");
  await act(async () => fireEvent.changeText(screen.getByTestId("profile-name"), "Meera"));
  await act(async () => fireEvent.press(screen.getByTestId("profile-avatar-initial")));
  expect(useSessionStore.getState()).toMatchObject({ displayName: "Meera", avatar: "initial" });
});

it("switches the theme from the previews", async () => {
  await open("/settings/appearance");
  await act(async () => fireEvent.press(screen.getByTestId("profile-theme-light")));
  expect(useThemeStore.getState().pref).toBe("light");
});
