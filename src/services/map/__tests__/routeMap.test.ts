import { OfflineManager } from "@maplibre/maplibre-react-native";

import { useRouteMapStore } from "@/stores/routeMapStore";
import {
  clearTripPack,
  planRouteMap,
  routeBoxes,
  saveRouteMap,
} from "@/services/map/offlinePacks";

jest.mock("@maplibre/maplibre-react-native", () => ({
  OfflineManager: { createPack: jest.fn(), getPacks: jest.fn(async () => []), deletePack: jest.fn() },
}));

// Mumbai to Pune, a point every ~1 km with a bend in the middle.
const ROAD = Array.from({ length: 121 }, (_, i): [number, number] => [
  72.88 + i * 0.008,
  19.08 - (i < 60 ? 0 : (i - 60) * 0.0095),
]);

const inside = ([lng, lat]: [number, number], b: number[]) =>
  lng >= b[0] && lat >= b[1] && lng <= b[2] && lat <= b[3];

it("covers every bit of the road with small boxes, also between far-apart points", () => {
  for (const coords of [ROAD, [ROAD[0], ROAD[60]]]) {
    const boxes = routeBoxes(coords);
    for (let i = 0; i + 1 < coords.length; i++) {
      for (let k = 0; k <= 20; k++) {
        const p: [number, number] = [
          coords[i][0] + ((coords[i + 1][0] - coords[i][0]) * k) / 20,
          coords[i][1] + ((coords[i + 1][1] - coords[i][1]) * k) / 20,
        ];
        expect(boxes.some((b) => inside(p, b))).toBe(true);
      }
    }
    for (const b of boxes)
      expect(Math.max(b[2] - b[0], b[3] - b[1])).toBeLessThan(0.13);
  }
  expect(routeBoxes([])).toEqual([]);
});

it("keeps the download sensible, and says when a route is too long to cover", () => {
  const near = planRouteMap(ROAD.slice(0, 30));
  expect(near.maxZoom).toBe(14);
  expect(near.partial).toBe(false);
  const far = planRouteMap([
    [72.8, 19],
    [88.3, 22.5],
  ]);
  expect(far.partial).toBe(true);
  expect(far.maxZoom).toBe(13);
  // Rough sizes people are asked to agree to: tens of MB at the very most.
  expect(planRouteMap(ROAD).mb).toBeLessThan(30);
  expect(far.mb).toBeLessThan(50);
});

describe("saveRouteMap", () => {
  const plan = {
    boxes: [
      [0, 0, 1, 1],
      [1, 1, 2, 2],
    ] as [number, number, number, number][],
    maxZoom: 13,
    mb: 1,
    partial: false,
  };
  const createPack = OfflineManager.createPack as jest.Mock;
  beforeEach(() => {
    createPack.mockReset().mockImplementation(async (_o, progress) => {
      progress({}, { state: "complete", percentage: 100 });
      return { id: "p" };
    });
    Object.assign(OfflineManager, {
      createPack,
      getPacks: async () => [],
      deletePack: jest.fn(async () => {}),
    });
  });

  it("is saved only when every box came in", async () => {
    const seen: number[] = [];
    await expect(saveRouteMap(plan, (done) => seen.push(done))).resolves.toBe(
      true,
    );
    expect(seen).toEqual([0, 1, 2]);
    createPack.mockRejectedValueOnce(new Error("disk full"));
    await expect(saveRouteMap({ ...plan }, () => {})).resolves.toBe(false);
  });

  it("stops a box that hangs, and a retry only fetches what's missing", async () => {
    jest.useFakeTimers();
    try {
      const again = { ...plan };
      createPack
        .mockImplementationOnce(async (_o, progress) => {
          progress({}, { state: "complete", percentage: 100 });
          return { id: "first" };
        })
        .mockImplementationOnce(async () => ({ id: "stuck" }));
      const save = saveRouteMap(again, () => {});
      await jest.advanceTimersByTimeAsync(91_000);
      await expect(save).resolves.toBe(false);
      expect(OfflineManager.deletePack).toHaveBeenCalledWith("stuck");
      expect(OfflineManager.deletePack).not.toHaveBeenCalledWith("first");
      createPack.mockClear();
      await expect(saveRouteMap(again, () => {})).resolves.toBe(true);
      expect(createPack).toHaveBeenCalledTimes(1);
      expect(createPack.mock.calls[0][0].bounds).toEqual(plan.boxes[1]);
    } finally {
      jest.useRealTimers();
    }
  });

  it("forgets the saved route with the trip", async () => {
    useRouteMapStore.getState().begin("r1:1,2", plan);
    await clearTripPack();
    useRouteMapStore.getState().update(plan, { state: "saved" });
    expect(useRouteMapStore.getState().save).toBeNull();
  });

  it("stops when the trip is left", async () => {
    createPack.mockImplementationOnce(async (_o, progress) => {
      await clearTripPack();
      progress({}, { state: "complete", percentage: 100 });
      return { id: "p" };
    });
    await expect(saveRouteMap(plan, () => {})).resolves.toBe(false);
    expect(createPack).toHaveBeenCalledTimes(1);
  });
});
