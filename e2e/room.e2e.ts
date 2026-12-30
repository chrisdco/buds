// A meet-up from start to finish, as one ordered test: each step continues
// from where the last left the app. Uses a fixed mock location (Mumbai).
import { test } from "@e2e-dev/mobile";
import { expect, type Screen } from "e2e";

import { longPressMap, MUMBAI, openHome, startFlow, submitAndOpenMap } from "./helpers";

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
      // The miss can land on "Where to?" just above: leave the search again.
      const search = screen.getByTestId("dest-search-field");
      if (await search.isVisible()) {
        await screen.getByTestId("nav-back").tap();
        await expect(search).toBeHidden();
      }
    }
  }
}

test("meet up: create, search, route, arrive, end", async ({ app, device, screen }) => {
  await device.setLocation(MUMBAI);
  await openHome(app, screen);

  await test.step("create a room", async () => {
    await startFlow(screen, "converge");
    await expect(screen.getByText("Where are you meeting?")).toBeVisible();
    // Asked only while the app has no name yet (as on a cleared install),
    // below the fold on this screen.
    const yourName = screen.getByTestId("create-your-name");
    await screen.scrollUntilVisible(screen.getByTestId("create-name"));
    if (await yourName.isVisible()) await yourName.fill("Tester");
    await submitAndOpenMap(screen);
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
    await expect(screen.getByTestId("adjust-confirm")).toBeVisible();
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
    await expect(screen.getByTestId("adjust-confirm")).toBeVisible();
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
    await expect(screen.getByText("Change where you're all going?")).toBeVisible();
    await screen.getByTestId("confirm-ok").tap();
    // Inside the radius you arrive on your own; "I'm here" covers a pin
    // that landed a little off.
    const checkIn = screen.getByTestId("room-cta-checkin");
    if (await checkIn.isVisible()) await checkIn.tap();
    await expect(screen.getByTestId("arrival-card-self")).toBeVisible({ timeout: 45_000 });
    await expect(screen.getByText("You've arrived")).toBeVisible();
    // Alone in the room: the card offers the invite, the sheet ends the trip.
    await expect(screen.getByTestId("arrival-wrap-up")).toBeVisible();
    await screen.getByTestId("room-cta-endTrip").tap();
    await expect(screen.getByText("End trip for everyone?")).toBeVisible();
    await screen.getByTestId("confirm-ok").tap();
    // The trip is over: its recap opens, and back leads Home.
    await expect(screen.getByTestId("trip-ended")).toBeVisible({ timeout: 15_000 });
    await screen.getByTestId("nav-back").tap();
    await expect(screen.getByText("Where to?")).toBeVisible({ timeout: 15_000 });
  });
});
