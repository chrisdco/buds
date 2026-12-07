// Port of the Maestro room flows (home-create-room, dest-search,
// member-focus, destination-route, arrival) as one ordered test: each step
// continues from where the last left the app, like .maestro/suite.yml.
// Fixed mock location (Mumbai); permissions come from e2e.config.ts.
import { test } from "@e2e-dev/mobile";
import { expect, type Screen } from "e2e";

// A map long-press: a zero-distance swipe held long enough to register.
async function longPressMap(screen: Screen, y: `${number}%`) {
  await screen.swipe({ from: { x: "50%", y }, to: { x: "50%", y }, duration: 800 });
}

// Opens your member detail. A tap while the sheet is still resizing (a
// route just landed) can miss, so tap again once if nothing opened.
async function openMemberDetail(screen: Screen) {
  for (let i = 0; i < 2; i++) {
    await screen.getByTestId(/^member-card-/).tap();
    try {
      await expect(screen.getByText("Focus on map")).toBeVisible({ timeout: 5_000 });
      return;
    } catch (e) {
      if (i === 1) throw e;
    }
  }
}

// A freshly booted CI emulator can put a system app in front of the first
// launch (System UI still settling): reopen once before failing.
async function openHome(app: { open: () => Promise<unknown> }, screen: Screen) {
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

test("create a room, search, route, arrive, end", async ({ app, device, screen }) => {
  await device.setLocation({ latitude: 19.076, longitude: 72.8777 });
  await openHome(app, screen);

  await test.step("create a room", async () => {
    await screen.getByTestId("home-create").tap();
    await expect(screen.getByText("Choose a mode")).toBeVisible();
    // Asked only while the app has no name yet (as on a cleared install).
    const yourName = screen.getByTestId("create-your-name");
    if (await yourName.isVisible()) await yourName.fill("Tester");
    await screen.getByTestId("create-submit").tap();
    await expect(screen.getByTestId("room-invite")).toBeVisible({ timeout: 15_000 });
  });

  await test.step("destination search: chip toggle, empty search, adjust-pin cancel", async () => {
    await screen.getByTestId("room-dest-search").tap();
    await expect(screen.getByText("Set destination")).toBeVisible();
    await screen.getByTestId("dest-search-cat-petrol").tap();
    await expect(screen.getByDisplayValue("Petrol station")).toBeVisible();
    await screen.getByTestId("dest-search-cat-petrol").tap();
    await expect(screen.getByDisplayValue("Petrol station")).toBeHidden();
    await screen.getByTestId("dest-search-field").fill("xyz-no-such-place-abc");
    // No results, or no search at all (a local stack without the places function).
    await expect(screen.getByText(/No places found|Couldn't search/)).toBeVisible({ timeout: 15_000 });
    await screen.getByTestId("dest-search-map").tap();
    await expect(screen.getByTestId("room-dest-search")).toBeVisible();
    await longPressMap(screen, "40%");
    await expect(screen.getByText("Drag the map to fine-tune the pin")).toBeVisible();
    await screen.getByTestId("adjust-cancel").tap();
    await expect(screen.getByTestId("room-dest-search")).toBeVisible();
  });

  await test.step("member focus from the detail screen", async () => {
    await openMemberDetail(screen);
    await screen.getByTestId("member-follow").tap();
    await expect(screen.getByTestId("lens-focus")).toBeVisible();
    await screen.getByTestId("room-recenter").tap();
    await expect(screen.getByTestId("lens-focus")).toBeHidden();
  });

  await test.step("destination ~1 km away gets a road route and Navigate", async () => {
    await longPressMap(screen, "30%");
    await expect(screen.getByText("Drag the map to fine-tune the pin")).toBeVisible();
    // The press point alone lands ~120 m from you (the camera frames you
    // above the sheet). The pin stays screen-centered, so dragging the map
    // up moves it ~1 km south: far enough for Navigate, not "I'm here".
    await screen.swipe({ from: { x: "50%", y: "70%" }, to: { x: "50%", y: "25%" }, duration: 600 });
    // A first destination saves straight from the pin card.
    await screen.getByTestId("adjust-confirm").tap();
    await expect(screen.getByTestId("room-cta-navigate")).toBeVisible({ timeout: 30_000 });
  });

  await test.step("destination on your own spot: arrive, then end the trip", async () => {
    // "Meet at my location" pins exactly where you are, wherever the camera is.
    await screen.getByTestId("room-dest-search").tap();
    await screen.getByTestId("dest-search-here").tap();
    await screen.getByTestId("adjust-confirm").tap();
    // Replacing one asks once more.
    await expect(screen.getByText("Change room destination?")).toBeVisible();
    await screen.getByTestId("confirm-ok").tap();
    // Inside the radius you arrive on your own; "I'm here" covers a pin
    // that landed a little off.
    const checkIn = screen.getByTestId("room-cta-checkin");
    if (await checkIn.isVisible()) await checkIn.tap();
    await expect(screen.getByTestId("arrival-card-self")).toBeVisible({ timeout: 45_000 });
    await expect(screen.getByText("You've arrived")).toBeVisible();
    await screen.getByTestId("arrival-wrap-up").tap();
    await expect(screen.getByText("End trip for everyone?")).toBeVisible();
    await screen.getByTestId("confirm-ok").tap();
    // The host who ended it goes straight Home (no "Room closed" alert).
    await expect(screen.getByText("Where to?")).toBeVisible({ timeout: 15_000 });
  });
});
