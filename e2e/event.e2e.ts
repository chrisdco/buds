// An event room: create it at your own spot, see the plan on the map, open
// the itinerary, add a car and take the wheel, then end it.
import { test } from "@e2e-dev/mobile";
import { expect } from "e2e";

import { MUMBAI, openHome, setName, startFlow, submitAndOpenMap } from "./helpers";

test("create an event, see the itinerary, add and drive a car", async ({ app, device, screen }) => {
  await device.setLocation(MUMBAI);
  await openHome(app, screen);
  await setName(screen);

  await test.step("an event needs a first stop", async () => {
    await startFlow(screen, "event");
    await expect(screen.getByText("Where's the first stop?")).toBeVisible();
    await screen.getByTestId("create-submit").tap();
    await expect(screen.getByText("Pick the first stop.")).toBeVisible();
    await screen.getByTestId("create-dest-mine").tap();
    // The emulator reports a position once, when it's set: send it again now
    // that the app is asking.
    await device.setLocation(MUMBAI);
    await expect(screen.getByTestId("create-dest-chosen")).toBeVisible({ timeout: 20_000 });
    await submitAndOpenMap(screen);
  });

  await test.step("the plan pill opens the itinerary", async () => {
    await expect(screen.getByTestId("trip-context")).toBeVisible();
    await screen.getByTestId("plan-pill").tap();
    await expect(screen.getByTestId("itinerary-stop-0")).toBeVisible();
    await screen.getByTestId("nav-back").tap();
  });

  await test.step("add a car and drive it", async () => {
    await screen.getByTestId("context-cars").tap();
    await screen.getByTestId("cars-name").fill("Swift");
    await screen.getByTestId("cars-add").tap();
    await screen.getByTestId(/^cars-drive-/).tap();
    await expect(screen.getByTestId(/^cars-leave-/)).toBeVisible();
    await screen.getByTestId("nav-back").tap();
    await expect(screen.getByText("Your car: Swift")).toBeVisible();
  });

  await test.step("end the event", async () => {
    await screen.getByTestId("room-settings").tap();
    const end = screen.getByTestId("settings-end");
    await screen.scrollUntilVisible(end);
    await end.tap();
    await screen.getByTestId("confirm-ok").tap();
    await expect(screen.getByTestId("trip-ended")).toBeVisible({ timeout: 15_000 });
  });
});
