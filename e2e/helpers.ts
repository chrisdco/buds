// Shared steps for the e2e tests. Each test starts from Home with a fixed
// mock location (Mumbai); CI grants permissions before the run.
import { expect, type Screen } from "e2e";

export const MUMBAI = { latitude: 19.076, longitude: 72.8777 };

type Opens = { open: () => Promise<unknown> };

// A freshly booted CI emulator can put a system app in front of the first
// launch (System UI still settling): reopen once before failing.
export async function openHome(app: Opens, screen: Screen) {
  for (let i = 0; i < 2; i++) {
    await app.open();
    try {
      await expect(screen.getByText("Where to?")).toBeVisible({ timeout: 45_000 });
      return;
    } catch (e) {
      if (i === 1) throw e;
    }
  }
}

// A cleared install has no name yet, and every new trip asks for one first.
export async function setName(screen: Screen) {
  await screen.getByTestId("tab-profile").tap();
  await screen.getByTestId("profile-edit").tap();
  await screen.getByTestId("profile-name").fill("Tester");
  await screen.getByTestId("nav-back").tap();
  await screen.getByTestId("tab-home").tap();
  await expect(screen.getByText("Where to?")).toBeVisible();
}

// Home -> search -> "Set location on map" -> the chooser's row for that kind of trip.
export async function startFlow(screen: Screen, kind: string) {
  await screen.getByTestId("home-search").tap();
  await screen.scrollUntilVisible(screen.getByTestId("plan-map"));
  await screen.getByTestId("plan-map").tap();
  await expect(screen.getByText("What's the plan?")).toBeVisible();
  await screen.getByTestId(`create-mode-${kind}`).tap();
}

// Create opens the invite over the new room; back goes to its map.
export async function submitAndOpenMap(screen: Screen) {
  await screen.getByTestId("create-submit").tap();
  await expect(screen.getByTestId("invite-whatsapp")).toBeVisible({ timeout: 20_000 });
  await screen.getByTestId("nav-back").tap();
  await expect(screen.getByTestId("room-invite")).toBeVisible({ timeout: 15_000 });
}

// A map long-press: a zero-distance swipe held long enough to register.
export async function longPressMap(screen: Screen, y: `${number}%`) {
  await screen.swipe({ from: { x: "50%", y }, to: { x: "50%", y }, duration: 800 });
}
