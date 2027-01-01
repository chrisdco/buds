import { myReadiness, readiness, readyList } from "@/features/room/ready";
import type { MemberLive } from "@/types/contracts";

const NOW = 1_800_000_000_000;
const m = (over: Partial<MemberLive> = {}): MemberLive => ({
  userId: "a",
  memberId: "ma",
  name: "Asha",
  role: "traveler",
  sharing: true,
  arrivedAt: null,
  online: true,
  moving: false,
  pos: { lat: 19, lng: 73, atMs: NOW - 5_000, source: "tick" },
  ...over,
});

it("only a fresh, live position counts as ready", () => {
  expect(readiness(m(), NOW)).toEqual({ level: "ok", text: "Sharing live" });
  expect(readiness(m({ sharing: false }), NOW).level).toBe("off");
  expect(readiness(m({ pos: undefined }), NOW).level).toBe("off");
  const frozen = m({ pos: { lat: 19, lng: 73, atMs: NOW - 10 * 60_000, source: "tick" } });
  expect(readiness(frozen, NOW)).toEqual({ level: "off", text: "Location updated 10 min ago" });
  expect(readiness({ ...frozen, online: false }, NOW).level).toBe("off");
});

it("warns before the phone goes into a pocket", () => {
  expect(readiness(m({ risk: true }), NOW).level).toBe("warn");
  expect(readiness(m({ viaWeb: true }), NOW).text).toContain("browser");
  expect(myReadiness(readiness(m({ risk: true }), NOW)).text).toContain("Your phone");
});

it("lists travelers with problems first", () => {
  const list = readyList([m(), m({ userId: "b", name: "Bo", sharing: false }), m({ userId: "c", role: "spectator" })], NOW);
  expect(list.map(({ m: x }) => x.userId)).toEqual(["b", "a"]);
});
