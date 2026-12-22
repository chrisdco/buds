import { buildLiveViews, buildRestViews, roadStep, LIVE_FOR_MS, type TripView } from "@/features/widgets/build";
import { createTripWidgets, HEARTBEAT_MS, LIVE_GAP_MS } from "@/features/widgets/post";
import type { ActiveRoomRef } from "@/lib/activeRoom";
import { modeRegistry } from "@/modes/registry";
import type { ClientSnapshot } from "@/modes/types";
import type { MemberLive } from "@/types/contracts";

const NOW = new Date(2026, 11, 22, 12, 0).getTime(); // a Tuesday
const MIN = 60_000;
const HOUR = 60 * MIN;
const clock = (ms: number) => `${new Date(ms).getHours()}:${String(new Date(ms).getMinutes()).padStart(2, "0")}`;

const member = (userId: string, name: string, over: Partial<MemberLive> = {}): MemberLive =>
  ({ userId, memberId: `m-${userId}`, name, role: "traveler", sharing: true, online: true, arrivedAt: null, status: null, ...over }) as MemberLive;

function live(
  members: MemberLive[],
  etaMin: Record<string, number> = {},
  over: { nearDest?: boolean; dest?: null; progress?: Record<string, number> } = {},
) {
  const snap = {
    room: { id: "r1", name: "Beach day", mode: "converge", status: "active", settings: {} },
    members: Object.fromEntries(members.map((m) => [m.userId, m])),
    destRoom: over.dest === null ? null : { lat: 19.1, lng: 72.8, label: "Juhu Beach" },
    destByMember: {},
    routes: Object.fromEntries(Object.entries(etaMin).map(([u, m]) => [u, { durationS: m * 60, distanceM: 1000, coords: [] }])),
    units: "km",
  } as unknown as ClientSnapshot;
  const strategy = modeRegistry.converge;
  return buildLiveViews({
    snap,
    strategy,
    insights: strategy.computeInsights(snap, "me"),
    myUserId: "me",
    nearDest: over.nearDest ?? false,
    nowMs: NOW,
    progress: over.progress ?? {},
    formatTime: clock,
  });
}

const at = (min: number) => new Date(NOW - min * MIN).toISOString();

describe("buildLiveViews", () => {
  it("says when you arrive, who's there and who is last, in clock times", () => {
    const v = live([member("me", "Chris"), member("a", "Asha", { arrivedAt: at(3) }), member("k", "Kabir Rao"), member("r", "Rohan")], {
      me: 12,
      k: 70,
      r: 20,
    })![0];
    expect(v).toMatchObject({
      kind: "live",
      eyebrow: "Juhu Beach",
      headline: "You arrive 12:12",
      side: "1 of 4 there",
      foot: "Kabir is last, 13:10",
      cta: "Open map",
      url: "buds://room/r1",
      pose: "moving",
    });
    expect(JSON.stringify(v)).not.toMatch(/\d+ min/);
  });

  it("offers check-in when you're close", () => {
    expect(live([member("me", "Chris"), member("a", "Asha")], { me: 1 }, { nearDest: true })![0]).toMatchObject({
      kind: "close",
      headline: "You're close",
      cta: "Check in",
    });
  });

  it("names whoever was first once everyone's here", () => {
    const v = live([member("me", "Chris", { arrivedAt: at(2) }), member("r", "Rohan", { arrivedAt: at(9) })])![0];
    expect(v).toMatchObject({ kind: "there", headline: "Everyone's here", foot: "Rohan was first", side: null, pose: "together" });
    expect(v.dots.every((d) => d.at === 1)).toBe(true);
  });

  it("fits a big group: you, the last and the front three, front one last", () => {
    const ids = ["a", "b", "c", "d", "e", "f", "g"];
    const progress = Object.fromEntries(ids.map((id, i) => [id, i / 10]));
    const dots = live([member("me", "Chris"), ...ids.map((id) => member(id, id))], {}, { progress: { ...progress, me: 0.25 } })![0].dots;
    expect(dots.map((d) => d.label)).toEqual(["A", "You", "E", "F", "G"]);
  });

  it("draws no dots without a destination, and keeps an emoji name whole", () => {
    expect(live([member("me", "Chris"), member("a", "Asha")], {}, { dest: null })![0]).toMatchObject({ dots: [], headline: "Sharing live" });
    expect(live([member("me", "Chris"), member("a", "🦊 Fox")])![0].dots.map((d) => d.label)).toContain("🦊");
  });

  it("stops claiming to know after an hour of silence", () => {
    const [now, later] = live([member("me", "Chris")])!;
    expect(now.untilMs).toBe(NOW + LIVE_FOR_MS);
    expect(later).toMatchObject({ kind: "paused", cta: "Rejoin", url: "buds://room/r1" });
  });

  it("has nothing to say before you're in the room", () => {
    expect(live([member("a", "Asha")])).toBeNull();
  });
});

describe("roadStep", () => {
  it("moves in steps, never past the flag before arriving", () => {
    expect([roadStep(1000, 1000), roadStep(510, 1000), roadStep(490, 1000), roadStep(0, 1000)]).toEqual([0, 0.5, 0.5, 0.95]);
    expect([roadStep(null, 1000), roadStep(0, 0)]).toEqual([0, 0]);
  });
});

describe("buildRestViews", () => {
  const ref = (id: string, over: Partial<ActiveRoomRef> = {}): ActiveRoomRef => ({ id, code: id, name: `Trip ${id}`, role: "traveler", ...over });
  const plan = (id: string, atMs: number) => ({ id, atMs, notifId: null, place: { name: `Place ${id}`, address: "", lat: 0, lng: 0 } });
  const rest = (over: Partial<Parameters<typeof buildRestViews>[0]>) =>
    buildRestViews({ active: null, planned: [], recents: [], nowMs: NOW, formatTime: clock, ...over });

  it("queues plans soonest first and always ends on an open invitation", () => {
    const views = rest({ planned: [plan("b", NOW + 20 * 24 * HOUR), plan("a", NOW + 3 * 24 * HOUR)], recents: [ref("x")] });
    expect(views.map((v) => v.kind)).toEqual(["next", "next", "idle"]);
    expect(views[0]).toMatchObject({ headline: "Place a", url: "buds://planned/a", untilMs: NOW + 3 * 24 * HOUR + 15 * MIN });
    expect(views[0].foot).toMatch(/12:00$/);
    expect(views[0].foot).not.toMatch(/tomorrow|today/i);
    expect(views[2]).toMatchObject({ untilMs: null, foot: "Last: Trip x" });
  });

  it("offers the trip you stepped out of, not one that ended or went cold", () => {
    const active = ref("x");
    expect(rest({ active, recents: [ref("x", { lastAtMs: NOW - HOUR })] })[0]).toMatchObject({ kind: "paused", url: "buds://room/x" });
    expect(rest({ active, recents: [ref("x", { lastAtMs: NOW - HOUR, endedAtMs: NOW })] })[0].kind).toBe("idle");
    expect(rest({ active, recents: [ref("x", { lastAtMs: NOW - 13 * HOUR })] })[0].kind).toBe("idle");
  });
});

describe("createTripWidgets", () => {
  const view = (over: Partial<TripView> = {}): TripView[] => [{ kind: "live", headline: "a", untilMs: 1, dots: [], ...over } as TripView];

  it("waits a minute for small moves, but not for arriving", () => {
    const post = jest.fn();
    const w = createTripWidgets(post);
    w.live(view(), 0);
    w.live(view({ headline: "b" }), LIVE_GAP_MS - 1);
    expect(post).toHaveBeenCalledTimes(1);
    w.live(view({ kind: "there" }), LIVE_GAP_MS - 1);
    expect(post).toHaveBeenCalledTimes(2);
    w.live(view({ kind: "there", headline: "c" }), 2 * LIVE_GAP_MS);
    expect(post).toHaveBeenCalledTimes(3);
  });

  it("stays quiet when nothing visible changed, with a heartbeat", () => {
    const post = jest.fn();
    const w = createTripWidgets(post);
    w.live(view(), 0);
    w.live(view({ untilMs: 99 }), 5 * MIN);
    expect(post).toHaveBeenCalledTimes(1);
    w.live(view({ untilMs: 99 }), HEARTBEAT_MS);
    expect(post).toHaveBeenCalledTimes(2);
  });

  it("posts at the next look once the home screen is in sight", () => {
    const post = jest.fn();
    const w = createTripWidgets(post);
    w.live(view(), 0);
    w.glance();
    expect(w.due(1_000)).toBe(true);
    w.live(view({ headline: "b" }), 1_000);
    expect(post).toHaveBeenCalledTimes(2);
  });

  it("doesn't let the lists talk over a running trip", () => {
    const post = jest.fn();
    const w = createTripWidgets(post);
    w.live(view(), 0);
    w.rest(view({ kind: "idle" }), 10);
    expect(post).toHaveBeenCalledTimes(1);
    w.endLive();
    w.rest(view({ kind: "idle" }), 20);
    expect(post).toHaveBeenCalledTimes(2);
  });
});
