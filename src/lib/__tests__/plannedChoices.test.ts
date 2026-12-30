import { clockOf, dayStart, firstPlanTime, nextDays, planTimeError, reminderFor, timeOn } from "@/lib/planned";

jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);

const at = (s: string) => new Date(s).getTime();
const MIN = 60_000;

describe("nextDays", () => {
  it("starts today and names the day after for screen readers", () => {
    const days = nextDays(at("2026-10-01T18:10:00"), 4);
    expect(days.map((d) => d.bottom)).toEqual(["1", "2", "3", "4"]);
    expect(days[0].top).toBe("Today");
    expect(days[1].label).toBe("Tomorrow");
  });

  it("starts tomorrow when today has no time left", () => {
    expect(nextDays(at("2026-10-01T23:57:00"), 4)[0].dayMs).toBe(at("2026-10-02T00:00:00"));
  });

  it("crosses the end of a year", () => {
    expect(nextDays(at("2026-12-30T10:00:00"), 4).map((d) => d.bottom)).toEqual(["30", "31", "1", "2"]);
  });
});

describe("firstPlanTime", () => {
  const now = at("2026-10-01T10:02:30");
  it("opens an hour out on a 5-minute mark", () => {
    expect(firstPlanTime(null, now)).toBe(at("2026-10-01T11:05:00"));
  });
  it("keeps a time already set, and drops one that has gone stale", () => {
    expect(firstPlanTime(at("2026-10-03T19:15:00"), now)).toBe(at("2026-10-03T19:15:00"));
    expect(firstPlanTime(at("2026-10-01T09:00:00"), now)).toBe(at("2026-10-01T11:05:00"));
  });
  it("survives a trip through the wheel", () => {
    const t = firstPlanTime(null, at("2026-10-01T23:20:00"));
    const { hour, minute } = clockOf(t);
    expect(timeOn(dayStart(t), hour, minute)).toBe(t);
    expect(planTimeError(t, now)).toBeNull();
  });
});

describe("reminderFor", () => {
  const now = at("2026-10-01T10:00:00");
  it("comes early when there's room, else on time", () => {
    expect(reminderFor(now + 60 * MIN, 15, now)).toEqual({ atMs: now + 45 * MIN, leadMin: 15 });
    expect(reminderFor(now + 10 * MIN, 15, now)).toEqual({ atMs: now + 10 * MIN, leadMin: 0 });
  });
});
