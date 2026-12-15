// The three tabs render and switch, and a For-you preset opens its own
// create screen.
import { test } from "@e2e-dev/mobile";
import { expect } from "e2e";

import { MUMBAI, openHome } from "./helpers";

test("tabs switch and a preset opens create", async ({ app, device, screen }) => {
  await device.setLocation(MUMBAI);
  await openHome(app, screen);

  await screen.getByTestId("tab-trips").tap();
  // Not "Past": the other tests run first and leave trips this week.
  await expect(screen.getByTestId("stat-trips")).toBeVisible();

  await screen.getByTestId("tab-profile").tap();
  await expect(screen.getByText("Your name")).toBeVisible();
  await expect(screen.getByText("Settings")).toBeVisible();

  await screen.getByTestId("tab-home").tap();
  await expect(screen.getByText("Where to?")).toBeVisible();

  await screen.getByTestId("trips-template-meet-up").tap();
  await expect(screen.getByText("Where are you meeting?")).toBeVisible();
  await screen.getByTestId("nav-back").tap();
  await expect(screen.getByText("Where to?")).toBeVisible();
});
