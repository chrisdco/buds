import type { Album } from "@/features/photos/album";
import { buildMemoryViews } from "@/features/widgets/memory";
import type { ActiveRoomRef } from "@/lib/activeRoom";

const DAY = 86_400_000;
const NOW = new Date(2026, 11, 22, 15).getTime();
const trip = (id: string) => ({ id, code: "X", name: `Trip ${id}`, role: "traveler", startedAtMs: new Date(2026, 9, 3).getTime() }) as ActiveRoomRef;
const album = (...ids: string[]) => ({ photos: ids.map((id) => ({ id })) }) as unknown as Album;
const args = {
  recents: [trip("a"), trip("b"), trip("none")],
  albums: { a: album("a1", "a2"), b: album("b1") },
  thumbs: { a1: "file:///a1", a2: "file:///a2", b1: "file:///b1" },
  nowMs: NOW,
};

it("gives each day its own photo and goes round all of them", () => {
  const views = buildMemoryViews(args);
  expect(new Set(views.map((v) => v.uri))).toEqual(new Set(["file:///a1", "file:///a2", "file:///b1"]));
  expect(views[0].uri).not.toBe(views[1].uri);
  expect(views[0].untilMs).toBe(new Date(2026, 11, 23).getTime());
  expect(views[views.length - 1].untilMs).toBeNull();
  expect(views[0]).toMatchObject({ when: expect.stringContaining("2026"), url: expect.stringMatching(/^buds:\/\/album\/[ab]$/) });
});

it("shows the same photo all day, and tomorrow the one it promised", () => {
  const views = buildMemoryViews(args);
  expect(buildMemoryViews({ ...args, nowMs: NOW + 5 * 3_600_000 })[0]).toEqual(views[0]);
  expect(buildMemoryViews({ ...args, nowMs: NOW + DAY })[0].uri).toBe(views[1].uri);
});

it("says so when there are no photos on this phone", () => {
  expect(buildMemoryViews({ ...args, thumbs: {} })).toMatchObject([{ uri: null, untilMs: null, title: "Trip photos" }]);
});
