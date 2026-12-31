import AsyncStorage from "@react-native-async-storage/async-storage";

import type { ActiveRoomRef } from "@/lib/activeRoom";
import { finishTrip, getRecentRooms, mergeArrivals, RECENTS_KEY } from "@/lib/activeRoom";
import {
  arrivalLabel,
  arrivalOrder,
  recapBounds,
  recapShareText,
  recapStats,
  statsLine,
} from "@/lib/tripRecap";
import { appendFix, flushTracks, getTrack, recordTrackFix, resetTrackCacheForTests, type TripTrack } from "@/lib/tripTrack";

const store: Record<string, string> = {};
jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async (k: string) => store[k] ?? null),
    setItem: jest.fn(async (k: string, v: string) => {
      store[k] = v;
    }),
    removeItem: jest.fn(async (k: string) => {
      delete store[k];
    }),
  },
}));

const MIN = 60_000;
// ~111 m per 0.001 deg of latitude.
const north = (track: TripTrack | null, steps: number, startLat = 19, atMs = 0): TripTrack | null => {
  let t = track;
  for (let i = 0; i < steps; i++) t = appendFix(t, startLat + i * 0.001, 72.8, atMs + i * 1000);
  return t;
};

const trip = (over: Partial<ActiveRoomRef> = {}): ActiveRoomRef => ({
  id: "r1",
  code: "ABC234",
  name: "Dinner",
  role: "traveler",
  destLabel: "Bandra Fort",
  buds: [
    { userId: "a", name: "Asha Rao" },
    { userId: "b", name: "Ravi" },
  ],
  startedAtMs: 0,
  endedAtMs: 42 * MIN,
  ...over,
});

describe("trip track", () => {
  it("measures along spaced points and ignores wobble in place", () => {
    let t = north(null, 11); // 10 steps of ~111 m
    expect(t!.pts).toHaveLength(11);
    expect(t!.distM).toBeGreaterThan(1100);
    expect(t!.distM).toBeLessThan(1125);
    const before = t!.distM;
    for (let i = 0; i < 50; i++) t = appendFix(t, 19.01 + (i % 2) * 0.0001, 72.8, 20_000 + i); // ~11 m wobble
    expect(t!.distM).toBe(before);
    expect(t!.lastMs).toBe(20_049);
  });

  it("thins itself when full, keeping the newest point", () => {
    const t = north(null, 401)!;
    expect(t.pts.length).toBeLessThanOrEqual(400);
    expect(t.pts[t.pts.length - 1]).toEqual([19 + 400 * 0.001, 72.8]);
    expect(t.pts[0]).toEqual([19, 72.8]);
  });

  it("keeps the whole of a long drive evenly drawn", () => {
    const t = north(null, 2500)!; // ~277 km
    const gaps = t.pts.slice(1).map((p, i) => (p[0] - t.pts[i][0]) * 111.2);
    expect(t.pts.length).toBeLessThanOrEqual(400);
    expect(Math.max(...gaps)).toBeLessThan(2);
  });

  it("writes nothing while parked", async () => {
    jest.useFakeTimers();
    try {
      resetTrackCacheForTests();
      recordTrackFix("parked", 19, 72.8, 0);
      await jest.advanceTimersByTimeAsync(31_000);
      const write = jest.spyOn(AsyncStorage, "setItem");
      write.mockClear();
      for (let i = 1; i < 50; i++) recordTrackFix("parked", 19, 72.8, i * 3000);
      await jest.advanceTimersByTimeAsync(120_000);
      expect(write).not.toHaveBeenCalled();
      recordTrackFix("parked", 19.001, 72.8, 200_000);
      await jest.advanceTimersByTimeAsync(31_000);
      expect(write).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it("records fixes per room and persists them", async () => {
    resetTrackCacheForTests();
    recordTrackFix("r9", 19, 72.8, 0);
    recordTrackFix("r9", 19.001, 72.8, 1000);
    await flushTracks();
    resetTrackCacheForTests();
    expect((await getTrack("r9"))?.pts).toHaveLength(2);
  });
});

describe("trip recap", () => {
  it("adds up time, distance and people", () => {
    const stats = recapStats(trip(), north(null, 11));
    expect(stats.durationMs).toBe(42 * MIN);
    expect(stats.distanceM).toBeGreaterThan(1000);
    expect(stats.people).toBe(3);
    expect(statsLine(stats, "km")).toBe("42 min · 1.1 km · 3 people");
  });

  it("leaves out what it doesn't know or isn't worth saying", () => {
    const stats = recapStats(trip({ startedAtMs: undefined, buds: [] }), north(null, 1));
    expect(stats).toEqual({ durationMs: null, distanceM: null, people: 1 });
    expect(statsLine(stats, "km")).toBe("");
  });

  it("orders arrivals and labels them from the start", () => {
    const order = arrivalOrder(trip().buds!, { b: 10 * MIN, a: 14 * MIN });
    expect(order.map((p) => p.userId)).toEqual(["b", "a"]);
    expect(arrivalLabel(14 * MIN, 0)).toBe("Arrived 14 min in");
    expect(arrivalLabel(10_000, 0)).toBe("Arrived right away");
    expect(arrivalLabel(undefined, 0)).toBeNull();
  });

  it("writes a share text with first names", () => {
    const text = recapShareText(trip(), recapStats(trip(), null), "km");
    expect(text).toBe("Dinner, to Bandra Fort with Asha and Ravi\n42 min · 3 people\nMade with Buds: https://buds-join.vercel.app");
  });

  it("frames the path and the destination, opening up a single point", () => {
    expect(recapBounds(null, null)).toBeNull();
    const [w, s, e, n] = recapBounds(null, { lat: 19, lng: 72.8 })!;
    expect(e - w).toBeCloseTo(0.004);
    expect(n - s).toBeCloseTo(0.004);
    const b = recapBounds(north(null, 11), { lat: 19.02, lng: 72.81 })!;
    expect(b[3]).toBeCloseTo(19.02);
    expect(b[2]).toBeCloseTo(72.81);
  });
});

describe("trip history for the recap", () => {
  it("keeps the first arrival time", () => {
    expect(mergeArrivals({ a: 1 }, { a: 5, b: 2 })).toEqual({ a: 1, b: 2 });
    expect(mergeArrivals(undefined, {})).toBeUndefined();
  });

  it("stamps the end and live arrivals on finish", async () => {
    store[RECENTS_KEY] = JSON.stringify([trip({ endedAtMs: undefined, arrivals: { a: 5 } })]);
    await finishTrip("r1", 99, { a: 7, b: 8 });
    const [r] = await getRecentRooms();
    expect(r.endedAtMs).toBe(99);
    expect(r.arrivals).toEqual({ a: 5, b: 8 });
  });
});
