import { facing, pathBetween, pointOn, turnToward } from "../drive";
import type { LngLat } from "../glide";

jest.mock("react-native-reanimated", () => ({ useReducedMotion: () => false }));

// East along one street, then north up the next (about 540 m each).
const CORNER: LngLat[] = [
  [77.59, 12.97],
  [77.595, 12.97],
  [77.595, 12.975],
];
const FROM: LngLat = [77.594, 12.97];
const TO: LngLat = [77.595, 12.971];

it("drives round a corner instead of cutting it", () => {
  const path = pathBetween(FROM, TO, CORNER);
  expect(path).toEqual([FROM, CORNER[1], TO]);
  expect(pointOn(path, 0.2).bearing).toBeCloseTo(90, 0);
  expect(pointOn(path, 0.9).bearing).toBeCloseTo(0, 0);
  expect(pointOn(path, 1).at).toEqual(TO);
});

it("goes straight without a road, off it, or when the road doubles back", () => {
  expect(pathBetween(FROM, TO, undefined)).toEqual([FROM, TO]);
  expect(pathBetween([77.594, 12.972], TO, CORNER)).toHaveLength(2);
  expect(pathBetween(TO, FROM, CORNER)).toEqual([TO, FROM]);
});

it("keeps facing the same way on GPS wobble", () => {
  expect(pointOn([FROM, [77.59401, 12.97]], 0.5).bearing).toBeNull();
  expect(pointOn([FROM, FROM], 0.5)).toEqual({ at: FROM, bearing: null });
});

it("turns the short way round", () => {
  expect(turnToward(350, 10, 0.5)).toBeCloseTo(0);
  expect(turnToward(10, 350, 0.5)).toBeCloseTo(0);
});

it("faces down the road, else the way the phone says", () => {
  expect(facing(FROM, CORNER, 270)).toBeCloseTo(90, 0);
  expect(facing([77.7, 12.9], CORNER, 270)).toBe(270);
  expect(facing([77.7, 12.9], undefined, undefined)).toBeNull();
});
