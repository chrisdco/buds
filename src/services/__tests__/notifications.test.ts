import * as Notifications from "expo-notifications";

import { setLocalReminder, shouldNotify } from "@/services/notifications";

jest.mock("expo-notifications", () => ({
  ...jest.requireActual("expo-notifications"),
  setNotificationHandler: jest.fn(),
  getPermissionsAsync: jest.fn(async () => ({ granted: true })),
  scheduleNotificationAsync: jest.fn(async (r: { identifier: string }) => r.identifier),
  cancelScheduledNotificationAsync: jest.fn(async () => {}),
}));

describe("setLocalReminder", () => {
  const schedule = Notifications.scheduleNotificationAsync as jest.Mock;
  const cancel = Notifications.cancelScheduledNotificationAsync as jest.Mock;
  beforeEach(() => jest.clearAllMocks());

  it("always uses the given id, so a second set replaces the first", async () => {
    const atMs = Date.now() + 3_600_000;
    await setLocalReminder("leg:r1", { title: "a", body: "", atMs });
    await setLocalReminder("leg:r1", { title: "b", body: "", atMs });
    expect(schedule.mock.calls.map(([r]) => r.identifier)).toEqual(["leg:r1", "leg:r1"]);
  });

  it("runs in order: a clear before a set never undoes it", async () => {
    const order: string[] = [];
    cancel.mockImplementationOnce(async () => {
      await new Promise((r) => setTimeout(r, 5));
      order.push("clear");
    });
    schedule.mockImplementationOnce(async () => order.push("set"));
    void setLocalReminder("leg:r1", null);
    await setLocalReminder("leg:r1", { title: "a", body: "", atMs: Date.now() + 3_600_000 });
    expect(order).toEqual(["clear", "set"]);
  });

  it("a time already past clears the old one", async () => {
    await setLocalReminder("leg:r1", { title: "a", body: "", atMs: Date.now() - 1 });
    expect(schedule).not.toHaveBeenCalled();
    expect(cancel).toHaveBeenCalledWith("leg:r1");
  });
});

describe("shouldNotify", () => {
  it("fires the first time an id is seen and records it", () => {
    const result = shouldNotify({}, "arrive:bob", 1_000);
    expect(result.fire).toBe(true);
    expect(result.fired["arrive:bob"]).toBe(1_000);
  });

  it("suppresses a repeat within the dedup window", () => {
    const after = shouldNotify({ "arrive:bob": 1_000 }, "arrive:bob", 5_000, 30_000);
    expect(after.fire).toBe(false);
    expect(after.fired["arrive:bob"]).toBe(1_000); // unchanged
  });

  it("fires again once the window has elapsed", () => {
    const after = shouldNotify({ "arrive:bob": 1_000 }, "arrive:bob", 40_000, 30_000);
    expect(after.fire).toBe(true);
    expect(after.fired["arrive:bob"]).toBe(40_000);
  });

  it("treats distinct ids independently", () => {
    const after = shouldNotify({ "arrive:bob": 1_000 }, "sep:self", 2_000);
    expect(after.fire).toBe(true);
    expect(after.fired["sep:self"]).toBe(2_000);
    expect(after.fired["arrive:bob"]).toBe(1_000);
  });
});
