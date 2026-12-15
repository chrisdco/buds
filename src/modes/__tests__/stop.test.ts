import { convergeStrategy } from "@/modes/converge";
import { leaderStrategy } from "@/modes/leader";
import { canRegroup, isAtStop, parseStop, routeTargetFor, stopProgress } from "@/modes/stop";
import type { ClientSnapshot } from "@/modes/types";
import { at, makeMember, makeRoom, makeRoomDest } from "@/testing/fixtures";

const STOP = { label: "Shell, NH48", lat: 18.6, lng: 73.7, by: "alice", at: "2026-12-10T10:00:00Z" };

function snap(over: Partial<ClientSnapshot> = {}): ClientSnapshot {
  return {
    room: makeRoom({ stop: STOP }),
    members: {
      alice: makeMember("alice", { pos: at(18.5, 73.8) }),
      bob: makeMember("bob", { pos: at(18.4, 73.9) }),
      carol: makeMember("carol", { pos: at(18.4, 73.9), arrivedAt: "2026-12-10T10:05:00Z" }),
      sam: makeMember("sam", { role: "spectator", pos: at(18.4, 73.9) }),
    },
    destRoom: makeRoomDest(18.9, 72.8),
    destByMember: {},
    routes: {},
    units: "km",
    ...over,
  };
}

describe("parseStop", () => {
  it("reads a stop and its server stamp", () => {
    expect(parseStop(STOP)).toEqual({
      label: "Shell, NH48",
      lat: 18.6,
      lng: 73.7,
      by: "alice",
      atMs: Date.parse(STOP.at),
    });
  });

  it("ignores missing or malformed stops", () => {
    expect(parseStop(null)).toBeNull();
    expect(parseStop(undefined)).toBeNull();
    expect(parseStop("x")).toBeNull();
    expect(parseStop([])).toBeNull();
    expect(parseStop({ lat: "x", lng: 1 })).toBeNull();
    expect(parseStop({ lat: 95, lng: 1 })).toBeNull();
  });

  it("names an unnamed stop", () => {
    expect(parseStop({ lat: 1, lng: 2, label: "  " })?.label).toBe("Regroup");
  });
});

describe("routeTargetFor", () => {
  it("sends travelers on the way to the stop first", () => {
    expect(routeTargetFor(convergeStrategy, snap(), "bob")).toMatchObject({ kind: "stop", lat: 18.6, lng: 73.7 });
  });

  it("leaves those who've arrived and spectators alone", () => {
    expect(routeTargetFor(convergeStrategy, snap(), "carol")).toMatchObject({ kind: "room", lat: 18.9 });
    expect(routeTargetFor(convergeStrategy, snap(), "sam")).toBeNull();
  });

  it("goes back to the destination once the stop is cleared", () => {
    const s = snap({ room: makeRoom({ stop: null }) });
    expect(routeTargetFor(convergeStrategy, s, "bob")).toMatchObject({ kind: "room", lat: 18.9 });
  });

  it("overrides following the leader in Convoy", () => {
    const s = snap({ room: makeRoom({ mode: "leader", leader_id: "alice", stop: STOP }) });
    expect(leaderStrategy.effectiveDestinationFor(s, "bob")?.kind).toBe("leader");
    expect(routeTargetFor(leaderStrategy, s, "bob")?.kind).toBe("stop");
  });
});

describe("canRegroup", () => {
  it("lets the host, and the leader in Convoy", () => {
    expect(canRegroup(makeRoom(), "alice")).toBe(true);
    expect(canRegroup(makeRoom(), "bob")).toBe(false);
    expect(canRegroup(makeRoom({ mode: "leader", leader_id: "bob" }), "bob")).toBe(true);
    expect(canRegroup(makeRoom({ mode: "converge", leader_id: "bob" }), "bob")).toBe(false);
    expect(canRegroup(makeRoom({ status: "ended" }), "alice")).toBe(false);
    expect(canRegroup(null, "alice")).toBe(false);
  });
});

describe("stopProgress", () => {
  const stop = parseStop(STOP)!;
  it("counts who's at the stop among travelers still on the way", () => {
    const members = [
      makeMember("alice", { pos: at(18.6, 73.7) }),
      makeMember("bob", { pos: at(18.6003, 73.7) }), // ~33 m off
      makeMember("dev", { pos: at(18.7, 73.7) }),
      makeMember("carol", { pos: at(18.6, 73.7), arrivedAt: "x" }),
      makeMember("sam", { role: "spectator", pos: at(18.6, 73.7) }),
      makeMember("eve"),
    ];
    expect(stopProgress(members, stop, 75)).toEqual({ here: ["alice", "bob"], total: 4 });
  });

  it("needs a position", () => {
    expect(isAtStop(makeMember("x"), stop, 75)).toBe(false);
  });
});
