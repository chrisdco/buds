import { etaMessage } from "@/lib/etaMessage";
import { positionText, smsUrl } from "@/lib/sms";
import { clockTime, dayOf } from "@/lib/time";
import { modeRegistry } from "@/modes/registry";
import type { ClientSnapshot } from "@/modes/types";
import type { MemberLive, RouteResult } from "@/types/contracts";

const NOW = 1_800_000_000_000;
const who = (userId: string, name: string, over: Partial<MemberLive> = {}): MemberLive => ({
  userId,
  memberId: `m-${userId}`,
  name,
  role: "traveler",
  sharing: true,
  arrivedAt: null,
  online: true,
  moving: true,
  pos: { lat: 19, lng: 73, atMs: NOW - 4_000, source: "tick" },
  ...over,
});
const route = (min: number, source: RouteResult["source"] = "osrm"): RouteResult => ({
  coords: [],
  distanceM: 1,
  durationS: min * 60,
  source,
  fetchedAt: NOW - 60_000,
});
const snap = (mode: "converge" | "leader", members: MemberLive[], routes: Record<string, RouteResult>) =>
  ({
    room: { id: "r", mode, leader_id: "a", settings: {}, status: "active" },
    members: Object.fromEntries(members.map((m) => [m.userId, m])),
    destRoom: { id: "d", label: "Lonavala", lat: 18.7, lng: 73.4 },
    destByMember: {},
    routes,
    units: "km",
  }) as unknown as ClientSnapshot;

it("writes arrival times for the group, and doesn't guess for who's gone quiet", () => {
  const members = [
    who("a", "Asha"),
    who("b", "Bo", { arrivedAt: new Date(NOW - 600_000).toISOString() }),
    who("c", "Cy", { pos: { lat: 19, lng: 73, atMs: NOW - 12 * 60_000, source: "tick" } }),
    who("d", "Di"),
  ];
  const text = etaMessage(
    snap("converge", members, { a: route(30), c: route(20), d: route(10, "straightline") }),
    modeRegistry.converge,
    NOW,
  );
  expect(text!.split("\n")).toEqual([
    "On the way to Lonavala",
    `Asha: about ${clockTime(NOW + 29 * 60_000)}`,
    `Bo: there since ${clockTime(NOW - 600_000)}`,
    "Cy: last seen 12 min ago",
    `Di: roughly ${clockTime(NOW + 9 * 60_000)}`,
    `(from Buds at ${clockTime(NOW)})`,
  ]);
});

it("doesn't pass off the way to the leader as an arrival", () => {
  const text = etaMessage(snap("leader", [who("a", "Asha"), who("b", "Bo")], { b: route(3) }), modeRegistry.leader, NOW);
  expect(text).toBeNull();
});

it("a text message says who, when and where, without a link to Buds", () => {
  const text = positionText({ name: "Asha", lat: 18.75, lng: 73.4, atMs: NOW }, NOW);
  expect(text).toBe(`It's Asha. I have no internet. At ${clockTime(NOW)} I was here: https://maps.google.com/?q=18.75000,73.40000`);
  expect(positionText({ name: "Asha", lat: 1, lng: 2, atMs: NOW, help: true })).toMatch(/^I need help\. It's Asha\./);
  // An old place says its day; an unknown time says nothing false.
  const old = positionText({ name: "Asha", lat: 1, lng: 2, atMs: NOW - 26 * 3_600_000 }, NOW);
  expect(old).toContain(`On ${dayOf(NOW - 26 * 3_600_000)} at `);
  expect(positionText({ name: "Asha", lat: 1, lng: 2, atMs: 0 }, NOW)).toContain("The last place I know I was: ");
  expect(smsUrl("a b")).toMatch(/^sms:[?&]body=a%20b$/);
});
