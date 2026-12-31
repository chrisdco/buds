import { clockTime } from "@/lib/time";
import { routeTargetFor } from "@/modes/stop";
import { travelers } from "@/modes/shared";
import type { ClientSnapshot, ModeStrategy } from "@/modes/types";
import { formatAgo, isPausedGuest, staleAge } from "@/stores/membersStore";

// "Where is everyone?" as plain text for a WhatsApp group, for the people
// who aren't in Buds. Clock times, not minutes: a message is read later. No
// positions and no link in it: it's news, not an invite.

/** Older than this, an arrival time would be a guess. */
const FRESH_MS = 2 * 60_000;

export function etaMessage(snap: ClientSnapshot, strategy: ModeStrategy, nowMs: number): string | null {
  const people = travelers(snap);
  if (people.length === 0) return null;
  const targets = people.map((m) => routeTargetFor(strategy, snap, m.userId));
  const places = new Set(targets.filter((t) => t && t.kind !== "leader").map((t) => t!.label ?? ""));
  const shared = places.size === 1 ? [...places][0] : null;
  let useful = false;

  const lines = people.map((m, i) => {
    if (m.arrivedAt) {
      useful = true;
      const at = Date.parse(m.arrivedAt);
      return `${m.name}: there${Number.isFinite(at) ? ` since ${clockTime(at)}` : ""}`;
    }
    const target = targets[i];
    const route = snap.routes[m.userId];
    const age = m.pos ? nowMs - m.pos.atMs : null;
    if (!m.sharing || isPausedGuest(m)) return `${m.name}: not sharing right now`;
    if (age == null) return `${m.name}: no location yet`;
    if ((staleAge(m, nowMs) ?? 0) > FRESH_MS) return `${m.name}: last seen ${formatAgo(age)}`;
    if (target?.kind === "leader") return `${m.name}: following ${target.label ?? "the leader"}`;
    if (!target || !route) return `${m.name}: on the way`;
    useful = true;
    const at = clockTime(Math.max(nowMs, route.fetchedAt + route.durationS * 1000));
    const to = shared ? "" : ` at ${target.label ?? "their place"}`;
    return `${m.name}: ${route.source === "straightline" ? "roughly" : "about"} ${at}${to}`;
  });
  if (!useful) return null;
  return [shared ? `On the way to ${shared}` : "Where everyone is", ...lines, `(from Buds at ${clockTime(nowMs)})`].join("\n");
}
