import { buildTripNotice, type TripNoticeProps } from "@/features/notice/build";
import { createTripNotice, MIN_GAP_MS } from "@/features/notice/tripNotice";
import { modeRegistry } from "@/modes/registry";
import type { ClientSnapshot } from "@/modes/types";
import type { MemberLive } from "@/types/contracts";

const NOW = Date.parse("2026-12-15T12:00:00Z");

const member = (userId: string, name: string, over: Partial<MemberLive> = {}): MemberLive =>
  ({
    userId,
    memberId: `m-${userId}`,
    name,
    role: "traveler",
    sharing: true,
    online: true,
    arrivedAt: null,
    status: null,
    ...over,
  }) as MemberLive;

function notice(
  members: MemberLive[],
  etaMin: Record<string, number>,
  over: { nearDest?: boolean; room?: object; dest?: null } = {},
) {
  const snap = {
    room: { id: "r1", name: "Beach day", mode: "converge", status: "active", settings: {}, ...over.room },
    members: Object.fromEntries(members.map((m) => [m.userId, m])),
    destRoom: over.dest === null ? null : { lat: 19.1, lng: 72.8, label: "Juhu Beach" },
    destByMember: {},
    routes: Object.fromEntries(
      Object.entries(etaMin).map(([u, min]) => [u, { durationS: min * 60, distanceM: 1000, coords: [] }]),
    ),
    units: "km",
  } as unknown as ClientSnapshot;
  const strategy = modeRegistry.converge;
  return buildTripNotice({
    snap,
    strategy,
    insights: strategy.computeInsights(snap, "me"),
    myUserId: "me",
    nearDest: over.nearDest ?? false,
    nowMs: NOW,
    serverNowMs: NOW,
    formatTime: (ms) => new Date(ms).toISOString().slice(11, 16),
  });
}

describe("buildTripNotice", () => {
  it("names the place, your arrival time, who's there and three people", () => {
    const n = notice(
      [
        member("me", "Chris"),
        member("a", "Asha Rao"),
        member("r", "Rohan"),
        member("k", "Kabir"),
        member("z", "Zoya", { arrivedAt: "2026-12-15T11:50:00Z" }),
      ],
      { me: 12, a: 4, r: 15, k: 9 },
    );
    expect(n).toMatchObject({
      label: "Juhu Beach · 12:12",
      headline: "1 of 5 there",
      people: "You 12 min · Asha 4 min · Rohan 15 min",
      note: null,
      canCheckIn: false,
    });
  });

  it("says when sharing is paused", () => {
    expect(notice([member("me", "Chris", { sharing: false }), member("a", "Asha")], {})).toMatchObject({
      headline: "Sharing paused",
      sharing: false,
    });
  });

  it("falls back to the room name with no destination", () => {
    expect(notice([member("me", "Chris"), member("a", "Asha")], {}, { dest: null })).toMatchObject({
      label: "Beach day",
      headline: "2 people sharing",
      people: null,
    });
  });

  it("offers the check-in only near the destination and before arriving", () => {
    expect(notice([member("me", "Chris")], { me: 1 }, { nearDest: true })?.canCheckIn).toBe(true);
    // Close enough to check in: no stale ETA, in the label or the people line.
    expect(notice([member("me", "Chris")], { me: 600 }, { nearDest: true })).toMatchObject({
      people: "You're close",
    });
    expect(notice([member("me", "Chris")], { me: 600 }, { nearDest: true })?.label).not.toMatch(/ · /);
    const here = member("me", "Chris", { arrivedAt: "2026-12-15T11:59:00Z" });
    expect(notice([here], {}, { nearDest: true })).toMatchObject({ canCheckIn: false, headline: "You've arrived" });
  });

  it("shows the newest active status from someone else", () => {
    const n = notice(
      [
        member("me", "Chris", { status: { k: "late", atMs: NOW } }),
        member("a", "Asha", { status: { k: "traffic", atMs: NOW - 10 * 60_000 } }),
        member("r", "Rohan M", { status: { k: "fuel", atMs: NOW - 60_000 } }),
        member("k", "Kabir", { status: { k: "food", atMs: NOW - 60 * 60_000 } }),
      ],
      {},
    );
    expect(n?.note).toBe("Rohan: Need fuel");
  });

  it("is nothing for a watcher", () => {
    expect(notice([member("me", "Chris", { role: "spectator" as never })], {})).toBeNull();
  });
});

describe("createTripNotice", () => {
  const props = (headline: string): TripNoticeProps => ({
    label: "x",
    headline,
    people: null,
    note: null,
    sharing: true,
    canCheckIn: false,
    pressed: null,
  });

  it("posts changes only, at most once per gap", () => {
    const post = jest.fn().mockResolvedValue(undefined);
    const n = createTripNotice(post);
    n.update(props("a"), "r", 0);
    n.update(props("b"), "r", 5_000);
    n.update(props("a"), "r", MIN_GAP_MS);
    expect(post).toHaveBeenCalledTimes(1);
    n.update(props("b"), "r", MIN_GAP_MS);
    expect(post).toHaveBeenCalledTimes(2);
  });

  it("posts at once after a button press", () => {
    const post = jest.fn().mockResolvedValue(undefined);
    const n = createTripNotice(post);
    n.update(props("a"), "r", 0);
    n.invalidate();
    n.update(props("a"), "r", 1_000);
    expect(post).toHaveBeenCalledTimes(2);
  });

  it("tries again after a failed post", async () => {
    const post = jest.fn().mockRejectedValueOnce(new Error("not active")).mockResolvedValue(undefined);
    const n = createTripNotice(post);
    n.update(props("a"), "r", 0);
    await Promise.resolve();
    await Promise.resolve();
    n.update(props("a"), "r", MIN_GAP_MS);
    expect(post).toHaveBeenCalledTimes(2);
  });
});
