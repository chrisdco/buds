import { cardLine, routeShape } from "@/features/photos/recapShape";

const points = (d: string) => [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);

it("lays any way you went flat, left to right, inside the box", () => {
  const ways: [number, number][][] = [
    [[19, 72.8], [18.9, 72.85], [18.6, 72.87]], // south
    [[18.6, 72.87], [18.9, 72.85], [19, 72.8]], // back north
    [[19, 73], [19.01, 72.7], [19, 72.4]], // west
    Array.from({ length: 900 }, (_, i) => [19 + Math.sin(i / 90) / 10, 72 + i / 900] as [number, number]),
    [[19, 72], [19.1, 72.1], [19, 72.2], [18.9, 72.1], [19, 72]], // a loop
  ];
  for (const way of ways) {
    const s = routeShape(way, 300, 60, 10)!;
    for (const [x, y] of points(s.d)) {
      expect(x).toBeGreaterThanOrEqual(9.9);
      expect(x).toBeLessThanOrEqual(290.1);
      expect(y).toBeGreaterThanOrEqual(9.9);
      expect(y).toBeLessThanOrEqual(50.1);
    }
    expect(s.start.x).toBeLessThanOrEqual(s.end.x + 0.1);
  }
});

it("draws nothing when nobody moved", () => {
  expect(routeShape([], 300, 60, 10)).toBeNull();
  expect(routeShape([[19, 72], [19, 72]], 300, 60, 10)).toBeNull();
});

it("says how far and with how many", () => {
  expect(cardLine({ distanceM: 96_000, durationMs: 1, people: 6 }, "metric" as never)).toMatch(/^96.* km with 5 buds$/);
  expect(cardLine({ distanceM: null, durationMs: null, people: 2 }, "metric" as never)).toBe("With 1 bud");
  expect(cardLine({ distanceM: null, durationMs: null, people: 1 }, "metric" as never)).toBe("");
});
