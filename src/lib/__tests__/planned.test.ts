import AsyncStorage from "@react-native-async-storage/async-storage";

import {
  addPlannedTrip,
  countdownLabel,
  planTimeError,
  whenLabel,
  type PlannedTrip,
} from "@/lib/planned";

jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);

describe("whenLabel / planTimeError", () => {
  const now = new Date("2026-10-01T10:00:00").getTime();

  it("labels by calendar day, then by date", () => {
    expect(whenLabel(new Date("2026-10-02T09:00:00").getTime(), now)).toMatch(/^Tomorrow /);
    expect(whenLabel(new Date("2026-10-05T09:00:00").getTime(), now)).toMatch(/Oct/);
  });

  it("rejects too soon and too far, accepts in between", () => {
    expect(planTimeError(now + 60_000, now)).toMatch(/5 minutes/);
    expect(planTimeError(now + 40 * 86_400_000, now)).toMatch(/30 days/);
    expect(planTimeError(now + 3_600_000, now)).toBeNull();
  });
});

describe("countdownLabel", () => {
  it("counts minutes, hours, then clock time", () => {
    const now = new Date("2026-10-01T10:00:00").getTime();
    expect(countdownLabel(now + 45 * 60_000, now)).toBe("In 45m");
    expect(countdownLabel(now + 3 * 3_600_000, now)).toBe("In 3h");
    expect(countdownLabel(now - 1000, now)).toBe("Due now");
  });
});

describe("far countdowns", () => {
  it("names the day on far countdowns", () => {
    const now = new Date("2026-10-01T10:00:00").getTime();
    const tomorrow = new Date("2026-10-02T08:00:00").getTime();
    expect(countdownLabel(tomorrow, now)).toMatch(/^Tomorrow /);
    // Past tomorrow it needs the date: "9:00 AM" alone reads as today.
    const nextWeek = new Date("2026-10-07T09:00:00").getTime();
    expect(countdownLabel(nextWeek, now)).toMatch(/Oct/);
  });
});

describe("addPlannedTrip cap", () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  it("returns the trips the cap evicted so their reminders can be cancelled", async () => {
    const base = Date.now() + 3_600_000;
    const mk = (i: number): PlannedTrip => ({
      id: `t${i}`,
      place: { name: `P${i}`, address: "", lat: 0, lng: 0 },
      atMs: base + i,
      notifId: `n${i}`,
    });
    for (let i = 0; i < 5; i++) {
      expect((await addPlannedTrip(mk(i))).evicted).toEqual([]);
    }
    const { trips, evicted } = await addPlannedTrip(mk(5));
    expect(trips).toHaveLength(5);
    expect(trips[0].id).toBe("t5");
    expect(evicted.map((t) => t.id)).toEqual(["t0"]);
  });
});
