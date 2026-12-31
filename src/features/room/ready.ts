import { presenceLabel, presenceOf, STALE_POS_MS, staleAge } from "@/stores/membersStore";
import type { MemberLive } from "@/types/contracts";

// "Ready to go?": who the group can really see, and who it may lose once
// phones go into pockets. Asked before leaving, when it can still be fixed.

export type ReadyLevel = "ok" | "warn" | "off";

export interface Readiness {
  level: ReadyLevel;
  text: string;
}

/** This phone's own link: without it, nothing here is known to be true now. */
export interface MyLink {
  connected: boolean;
  myUserId: string | null | undefined;
}

export function readiness(m: MemberLive, nowMs: number, link?: MyLink): Readiness {
  if (m.arrivedAt) return { level: "ok", text: "Already there" };
  if (link && !link.connected) {
    return m.userId === link.myUserId
      ? { level: "off", text: "You're offline" }
      : { level: "warn", text: "Can't check while you're offline" };
  }
  if (!m.sharing) return { level: "off", text: "Not sharing their location" };
  if (!m.pos) return { level: "off", text: "No location yet" };
  if ((staleAge(m, nowMs) ?? 0) > STALE_POS_MS || !m.online) {
    const state = presenceOf(m, nowMs);
    return { level: state === "reconnecting" ? "warn" : "off", text: presenceLabel(state, m, nowMs) };
  }
  if (m.viaWeb) return { level: "warn", text: "In a browser: stops when their phone locks" };
  if (m.risk) return { level: "warn", text: "Their phone may pause Buds in a pocket" };
  // Older versions of Buds don't say: not knowing isn't the same as fine.
  if (m.risk == null) return { level: "warn", text: "Can't check their phone. It may have an older Buds" };
  return { level: "ok", text: "Sharing live" };
}

/** Your own row, in the second person. */
export function myReadiness(r: Readiness): Readiness {
  const mine: Record<string, string> = {
    "Not sharing their location": "You're not sharing your location",
    "Their phone may pause Buds in a pocket": "Your phone may pause Buds in your pocket",
    "Can't check their phone. It may have an older Buds": "Checking your phone",
  };
  return { ...r, text: mine[r.text] ?? r.text };
}

/** Travelers, problems first. */
export function readyList(members: MemberLive[], nowMs: number, link?: MyLink): { m: MemberLive; r: Readiness }[] {
  const order: Record<ReadyLevel, number> = { off: 0, warn: 1, ok: 2 };
  return members
    .filter((m) => m.role === "traveler")
    .map((m) => ({ m, r: readiness(m, nowMs, link) }))
    .sort((a, b) => order[a.r.level] - order[b.r.level] || a.m.name.localeCompare(b.m.name));
}
