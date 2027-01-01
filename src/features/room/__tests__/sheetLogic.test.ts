import { memberMeta, memberValue, primaryAction, sortMembers } from "@/features/room/sheetLogic";
import type { MemberInsight } from "@/modes/types";
import type { MemberLive } from "@/types/contracts";

function m(userId: string, overrides: Partial<MemberLive> = {}): MemberLive {
  return {
    userId,
    memberId: `m-${userId}`,
    name: userId.toUpperCase(),
    role: "traveler",
    sharing: true,
    arrivedAt: null,
    online: true,
    appState: "fg",
    moving: true,
    ...overrides,
  };
}

const base = { isTraveler: true, hasDest: false, canSetDest: false, canCheckIn: false, nearDest: false };

describe("primaryAction (pinned CTA)", () => {
  it("prefers check-in when close, then navigate, then set, then invite", () => {
    expect(primaryAction({ ...base, hasDest: true, canCheckIn: true, nearDest: true })).toBe("checkin");
    expect(primaryAction({ ...base, hasDest: true, canCheckIn: true, nearDest: false })).toBe("navigate");
    expect(primaryAction({ ...base, canSetDest: true })).toBe("setDest");
    expect(primaryAction(base)).toBe("invite");
  });

  it("gives spectators navigate only when there's somewhere to go", () => {
    expect(primaryAction({ ...base, isTraveler: false, hasDest: true })).toBe("navigate");
    expect(primaryAction({ ...base, isTraveler: false })).toBeNull();
  });

  it("drops navigate once you've arrived, and wraps up once everyone has", () => {
    expect(primaryAction({ ...base, hasDest: true, arrived: true })).toBeNull();
    expect(primaryAction({ ...base, hasDest: true, arrived: true, allArrived: true, isHost: true })).toBe("endTrip");
    expect(primaryAction({ ...base, hasDest: true, arrived: true, allArrived: true })).toBe("leave");
    expect(primaryAction({ ...base, isTraveler: false, hasDest: true, allArrived: true })).toBeNull();
    expect(primaryAction({ ...base, isTraveler: false, allArrived: true, isHost: true })).toBe("endTrip");
  });
});

describe("member rows", () => {
  const insights: Record<string, MemberInsight> = {
    slow: { userId: "slow", etaS: 900, remainingM: 8000 },
    fast: { userId: "fast", etaS: 120, remainingM: 900 },
    done: { userId: "done", arrivedRank: 1 },
  };

  it("sorts SOS first, then soonest ETA, unknowns, arrived, spectators", () => {
    const sorted = sortMembers(
      [m("watch", { role: "spectator" }), m("done"), m("slow"), m("none"), m("fast"), m("help")],
      insights,
      new Set(["help"]),
    ).map((x) => x.userId);
    expect(sorted).toEqual(["help", "fast", "slow", "none", "done", "watch"]);
  });

  it("puts the deciding number on the right", () => {
    expect(memberValue(insights.fast, "km")).toMatch(/2\s*min/);
    expect(memberValue(insights.done, "km")).toBe("#1");
    expect(memberValue(undefined, "km")).toBeNull();
  });

  it("writes a status line with role, presence and distance left", () => {
    const tags = { isMe: false, isHost: true, isLeader: false, sos: false };
    expect(memberMeta(m("fast"), insights.fast, "km", Date.now(), tags)).toMatch(/^Host · .+ · 900 m left$/);
    expect(memberMeta(m("x"), undefined, "km", Date.now(), { ...tags, sos: true })).toBe(
      "SOS — needs help",
    );
    expect(memberMeta(m("w", { role: "spectator" }), undefined, "km", Date.now(), { ...tags, isHost: false })).toBe(
      "Watching",
    );
  });

  it("marks browser guests, and calls a closed page paused, not offline", () => {
    const tags = { isMe: false, isHost: false, isLeader: false, sos: false };
    const now = Date.now();
    const pos = { lat: 1, lng: 1, atMs: now - 3 * 60_000, source: "tick" as const };
    const gone = m("sam", { viaWeb: true, online: false, pos });
    expect(memberMeta(gone, undefined, "km", now, tags)).toBe("Browser · Paused, seen 3 min ago");
    expect(memberMeta(m("sam", { viaWeb: true, online: true, appState: "bg" }), undefined, "km", now, tags)).toBe("Browser · Paused");
    expect(memberMeta(m("sam", { viaWeb: true, online: true, appState: "fg", sharing: false, pos }), undefined, "km", now, tags)).toBe("Browser · Paused, seen 3 min ago");
    expect(memberMeta(m("sam", { viaWeb: true, online: true, appState: "fg" }), undefined, "km", now, tags)).not.toMatch(/Paused/);
    // The same silence from the app is still offline.
    expect(memberMeta({ ...gone, viaWeb: false }, undefined, "km", now, tags)).not.toMatch(/Paused/);
  });

  it("keeps the status line to three parts, dropping the shared-route note first", () => {
    const tags = { isMe: false, isHost: true, isLeader: false, sos: false };
    const overlap = { ...insights.fast, overlapPct: 80 };
    expect(memberMeta(m("fast"), overlap, "km", Date.now(), tags)).not.toMatch(/shared route/);
    expect(memberMeta(m("fast"), overlap, "km", Date.now(), { ...tags, isHost: false })).toMatch(/80% shared route$/);
  });
});
