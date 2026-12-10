import {
  clearsWhenMoving,
  MIN_STATUS_AGE_MS,
  MOVING_CLEAR_MS,
  shouldAutoClear,
  isActive,
  isHelpKind,
  kindsIn,
  parseStatus,
  statusAge,
  statusLabel,
  STATUS_KINDS,
  STATUS_TTL_MS,
  topSixFor,
} from "@/features/room/statuses";

const AT = "2026-12-10T10:00:00.000Z";
const atMs = Date.parse(AT);

describe("quick statuses", () => {
  it("parses a stored status", () => {
    expect(parseStatus({ k: "fuel", at: AT })).toEqual({ k: "fuel", text: undefined, mins: undefined, atMs });
    expect(parseStatus({ k: "late", mins: 20, at: AT })?.mins).toBe(20);
  });

  it("rejects missing, malformed and expired statuses", () => {
    expect(parseStatus(null)).toBeNull();
    expect(parseStatus("fuel")).toBeNull();
    expect(parseStatus([])).toBeNull();
    expect(parseStatus({ k: "fuel" })).toBeNull();
    expect(parseStatus({ k: "fuel", at: "garbage" })).toBeNull();
    expect(parseStatus({ k: "fuel", at: AT }, atMs + STATUS_TTL_MS + 1)).toBeNull();
  });

  it("caps custom text", () => {
    expect(parseStatus({ k: "custom", text: "  " + "x".repeat(40), at: AT })?.text).toHaveLength(24);
    expect(parseStatus({ k: "custom", text: "   ", at: AT })?.text).toBeUndefined();
  });

  it("expires after 30 minutes", () => {
    const s = parseStatus({ k: "break", at: AT })!;
    expect(isActive(s, atMs + STATUS_TTL_MS)).toBe(true);
    expect(isActive(s, atMs + STATUS_TTL_MS + 1)).toBe(false);
    expect(isActive(null, atMs)).toBe(false);
  });

  it("labels kinds, late minutes, custom text and unknown kinds", () => {
    expect(statusLabel({ k: "fuel" })).toBe("Need fuel");
    expect(statusLabel({ k: "late", mins: 20 })).toBe("Running late · 20 min");
    expect(statusLabel({ k: "late" })).toBe("Running late");
    expect(statusLabel({ k: "custom", text: "At gate 3" })).toBe("At gate 3");
    expect(statusLabel({ k: "from_a_newer_build" })).toBe("Status");
  });

  it("leads with six chips that fit the mode", () => {
    for (const mode of ["solo", "converge", "multitrack", "leader", "formation", undefined] as const) {
      const six = topSixFor(mode);
      expect(six).toHaveLength(6);
      expect(new Set(six).size).toBe(6);
      for (const k of six) expect(STATUS_KINDS[k as keyof typeof STATUS_KINDS]).toBeDefined();
    }
    expect(topSixFor("leader").slice(0, 3)).toEqual(["fuel", "puncture", "breakdown"]);
    expect(topSixFor("converge")[0]).toBe("late");
  });

  it("groups every kind once", () => {
    const all = (["car", "stop", "delay", "lost", "me"] as const).flatMap(kindsIn);
    expect(all.sort()).toEqual(Object.keys(STATUS_KINDS).sort());
  });

  it("marks help kinds", () => {
    expect(isHelpKind("puncture")).toBe(true);
    expect(isHelpKind("lost")).toBe(true);
    expect(isHelpKind("break")).toBe(false);
    expect(isHelpKind("custom")).toBe(false);
  });

  it("says how long ago", () => {
    expect(statusAge(atMs, atMs + 20_000)).toBe("now");
    expect(statusAge(atMs, atMs + 2 * 60_000)).toBe("2 min");
    expect(statusAge(atMs, atMs + 90 * 60_000)).toBe("1 h");
  });
});

describe("shouldAutoClear", () => {
  const T = 10_000_000;
  const st = (k: string, ageMs: number) => ({ k, atMs: T - ageMs });

  it("clears stopped kinds after a steady spell of moving", () => {
    expect(shouldAutoClear(st("break", MIN_STATUS_AGE_MS), T - MOVING_CLEAR_MS, T, T)).toBe(true);
    expect(shouldAutoClear(st("puncture", 10 * 60_000), T - 2 * MOVING_CLEAR_MS, T, T)).toBe(true);
  });

  it("waits for the moving spell and for the status to settle", () => {
    expect(shouldAutoClear(st("break", 10 * 60_000), T - MOVING_CLEAR_MS + 1, T, T)).toBe(false);
    expect(shouldAutoClear(st("break", MIN_STATUS_AGE_MS - 1), T - 5 * MOVING_CLEAR_MS, T, T)).toBe(false);
    expect(shouldAutoClear(st("break", 10 * 60_000), null, T, T)).toBe(false);
  });

  it("keeps statuses that stay true on the move", () => {
    for (const k of ["fuel", "late", "traffic", "lost", "battery", "network", "custom", "parking"]) {
      expect(clearsWhenMoving(k)).toBe(false);
      expect(shouldAutoClear(st(k, 10 * 60_000), T - 5 * MOVING_CLEAR_MS, T, T)).toBe(false);
    }
    expect(shouldAutoClear(null, T - 5 * MOVING_CLEAR_MS, T, T)).toBe(false);
  });
});
