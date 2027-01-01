// The three tabs render and switch, and Share live opens its own
// screen.
import { test } from "@e2e-dev/mobile";
import { expect } from "e2e";

import { MUMBAI, openHome } from "./helpers";

test("tabs switch and Share live opens", async ({ app, device, screen }) => {
  await device.setLocation(MUMBAI);
  await openHome(app, screen);

  await screen.getByTestId("tab-trips").tap();
  // Not "Past": the other tests run first and leave trips this week.
  await expect(screen.getByTestId("stat-trips")).toBeVisible();

  await screen.getByTestId("tab-profile").tap();
  await expect(screen.getByTestId("profile-edit")).toBeVisible();
  await expect(screen.getByTestId("profile-settings")).toBeVisible();

  await screen.getByTestId("tab-home").tap();
  await expect(screen.getByText("Where to?")).toBeVisible();

  await screen.getByTestId("home-share-live").tap();
  await expect(screen.getByTestId("create-submit")).toBeVisible();
  await screen.getByTestId("nav-back").tap();
  await expect(screen.getByText("Where to?")).toBeVisible();
});
