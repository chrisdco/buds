import { canManageEvent, eventState, isEvent, parseItinerary, stopCountLabel } from "@/features/event/itinerary";
import { makeMember, makeRoom } from "@/testing/fixtures";

const STOPS = [
  { label: "Ceremony", lat: 19.0, lng: 72.8, at: "2026-12-12T05:00:00Z" },
  { label: "Lunch", lat: 19.1, lng: 72.9 },
  { label: "Reception", lat: 19.2, lng: 72.9 },
];

describe("parseItinerary", () => {
  it("reads stops and their planned times", () => {
    const s = parseItinerary(STOPS);
    expect(s).toHaveLength(3);
    expect(s[0]).toEqual({ label: "Ceremony", lat: 19.0, lng: 72.8, atMs: Date.parse("2026-12-12T05:00:00Z") });
    expect(s[1].atMs).toBeNull();
  });

  it("skips malformed entries and names unnamed stops", () => {
    expect(parseItinerary(null)).toEqual([]);
    expect(parseItinerary({})).toEqual([]);
    const s = parseItinerary([null, "x", { lat: "a", lng: 1 }, { lat: 1, lng: 2, label: " " }]);
    expect(s).toEqual([{ label: "Stop", lat: 1, lng: 2, atMs: null }]);
  });
});

describe("eventState", () => {
  it("is null for ordinary trips", () => {
    expect(eventState(makeRoom())).toBeNull();
    expect(eventState(makeRoom({ kind: "trip", itinerary: STOPS }))).toBeNull();
    expect(isEvent(makeRoom({ kind: "event" }))).toBe(true);
  });

  it("gives the current and next stop", () => {
    const e = eventState(makeRoom({ kind: "event", itinerary: STOPS, current_stop_idx: 1 }))!;
    expect(e.current?.label).toBe("Lunch");
    expect(e.next?.label).toBe("Reception");
    expect(stopCountLabel(e)).toBe("Stop 2 of 3");
  });

  it("has no next stop at the end, and falls back to the first on a bad index", () => {
    expect(eventState(makeRoom({ kind: "event", itinerary: STOPS, current_stop_idx: 2 }))!.next).toBeNull();
    expect(eventState(makeRoom({ kind: "event", itinerary: STOPS, current_stop_idx: 9 }))!.idx).toBe(0);
    expect(eventState(makeRoom({ kind: "event", itinerary: STOPS, current_stop_idx: null }))!.current?.label).toBe(
      "Ceremony",
    );
  });
});

describe("canManageEvent", () => {
  const members = { bob: makeMember("bob", { isCohost: true }), carol: makeMember("carol") };
  it("lets the host and co-hosts", () => {
    expect(canManageEvent(makeRoom(), "alice", members)).toBe(true);
    expect(canManageEvent(makeRoom(), "bob", members)).toBe(true);
    expect(canManageEvent(makeRoom(), "carol", members)).toBe(false);
    expect(canManageEvent(makeRoom({ status: "ended" }), "alice", members)).toBe(false);
    expect(canManageEvent(null, "alice", members)).toBe(false);
  });
});
