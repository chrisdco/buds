// Port of .maestro/tabs.yml: the three tabs render and switch, and a
// For-you preset opens the create screen preselected.
import { test } from "@e2e-dev/mobile";
import { expect } from "e2e";

test("tabs switch and a preset opens create", async ({ app, device, screen }) => {
  await device.setLocation({ latitude: 19.076, longitude: 72.8777 });
  await app.open();
  // Cold start (fonts, session, splash) is slow on an emulator.
  await expect(screen.getByText("Where to?")).toBeVisible({ timeout: 60_000 });

  await screen.getByTestId("tab-trips").tap();
  // Not "Past": the room test runs first and leaves a trip this week.
  await expect(screen.getByTestId("stat-trips")).toBeVisible();

  await screen.getByTestId("tab-profile").tap();
  await expect(screen.getByText("Your name")).toBeVisible();
  await expect(screen.getByText("Settings")).toBeVisible();

  await screen.getByTestId("tab-home").tap();
  await expect(screen.getByText("Where to?")).toBeVisible();

  await screen.getByTestId("trips-template-meet-up").tap();
  await expect(screen.getByText("Meet up trip")).toBeVisible();
  await screen.getByTestId("nav-back").tap();
  await expect(screen.getByText("Where to?")).toBeVisible();
});
