import type { RoomMode } from "@/types/contracts";

// Quick statuses (docs/next-features.md §1): calm, one-tap trouble that
// isn't an emergency. The kinds mirror set_status() in migration 0016; a
// kind this build doesn't know (from a newer one) shows as "Status".

export type StatusKind =
  | "fuel"
  | "puncture"
  | "breakdown"
  | "break"
  | "food"
  | "washroom"
  | "traffic"
  | "late"
  | "lost"
  | "waiting"
  | "parking"
  | "here_where"
  | "battery"
  | "network"
  | "custom";

export type StatusGroup = "car" | "stop" | "delay" | "lost" | "me";

/** What's stored in room_members.status (the server stamps `at`). */
export interface StatusRow {
  k: string;
  text?: string;
  mins?: number;
  at: string;
}

/** A status a member has now, parsed and with its server time in ms. */
export interface MemberStatus {
  k: string;
  text?: string;
  mins?: number;
  atMs: number;
}

/** What the sheet sends: the server adds `at`. */
export interface StatusDraft {
  k: StatusKind;
  text?: string;
  mins?: 10 | 20 | 30;
}

export const STATUS_TTL_MS = 30 * 60_000;
export const CUSTOM_MAX = 24;
export const LATE_MINS = [10, 20, 30] as const;

interface KindInfo {
  label: string;
  group: StatusGroup;
}

export const STATUS_KINDS: Record<Exclude<StatusKind, "custom">, KindInfo> = {
  fuel: { label: "Need fuel", group: "car" },
  puncture: { label: "Puncture", group: "car" },
  breakdown: { label: "Breakdown", group: "car" },
  break: { label: "Taking a break", group: "stop" },
  food: { label: "Food stop", group: "stop" },
  washroom: { label: "Washroom", group: "stop" },
  traffic: { label: "Stuck in traffic", group: "delay" },
  late: { label: "Running late", group: "delay" },
  lost: { label: "Lost the group", group: "lost" },
  waiting: { label: "Waiting here", group: "lost" },
  parking: { label: "Can't find parking", group: "lost" },
  here_where: { label: "Here, where are you?", group: "lost" },
  battery: { label: "Low battery", group: "me" },
  network: { label: "Bad network", group: "me" },
};

export const GROUP_ORDER: { group: StatusGroup; title: string }[] = [
  { group: "car", title: "Car" },
  { group: "stop", title: "Stop" },
  { group: "delay", title: "Delay" },
  { group: "lost", title: "Lost" },
  { group: "me", title: "Me" },
];

/** Help kinds: the room should do something, not just know. */
export function isHelpKind(k: string): boolean {
  const info = STATUS_KINDS[k as keyof typeof STATUS_KINDS];
  return info?.group === "car" || info?.group === "lost";
}

/** The six chips the sheet leads with, by mode. */
export function topSixFor(mode: RoomMode | undefined): StatusKind[] {
  switch (mode) {
    case "converge":
      return ["late", "parking", "waiting", "here_where", "traffic", "lost"];
    case "solo":
      return ["late", "break", "battery", "traffic", "network", "waiting"];
    default:
      // Convoy, Stay together, Spread out: Car and Delay first.
      return ["fuel", "puncture", "breakdown", "traffic", "late", "break"];
  }
}

/** All kinds of one group, for "More". */
export function kindsIn(group: StatusGroup): StatusKind[] {
  return (Object.keys(STATUS_KINDS) as (keyof typeof STATUS_KINDS)[]).filter(
    (k) => STATUS_KINDS[k].group === group,
  );
}

/** Parse a row's status; null for none, malformed or expired. */
export function parseStatus(raw: unknown, nowMs?: number): MemberStatus | null {
  if (raw == null || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.k !== "string" || typeof r.at !== "string") return null;
  const atMs = Date.parse(r.at);
  if (!Number.isFinite(atMs)) return null;
  if (nowMs != null && nowMs - atMs > STATUS_TTL_MS) return null;
  return {
    k: r.k,
    text: typeof r.text === "string" && r.text.trim() ? r.text.trim().slice(0, CUSTOM_MAX) : undefined,
    mins: typeof r.mins === "number" ? r.mins : undefined,
    atMs,
  };
}

/** Active (not expired) at the given server time. */
export function isActive(s: MemberStatus | null | undefined, serverNowMs: number): s is MemberStatus {
  return s != null && serverNowMs - s.atMs <= STATUS_TTL_MS;
}

/** "Need fuel", "Running late · 20 min", "At gate 3". */
export function statusLabel(s: { k: string; text?: string; mins?: number }): string {
  if (s.k === "custom") return s.text ?? "Status";
  const info = STATUS_KINDS[s.k as keyof typeof STATUS_KINDS];
  if (!info) return "Status";
  if (s.k === "late" && s.mins) return `${info.label} · ${s.mins} min`;
  return info.label;
}

/**
 * Statuses about being stopped: once you're driving again they're over, so
 * they clear themselves. "Need fuel" and the delays stay: you move while
 * they're still true.
 */
const CLEARS_WHEN_MOVING: ReadonlySet<string> = new Set([
  "puncture",
  "breakdown",
  "break",
  "food",
  "washroom",
  "waiting",
  "here_where",
]);

/** Moving this long, steadily, means you're back on the road. */
export const MOVING_CLEAR_MS = 90_000;
/** A fresh status never auto-clears: you may set it while rolling to a stop. */
export const MIN_STATUS_AGE_MS = 3 * 60_000;

export function clearsWhenMoving(k: string): boolean {
  return CLEARS_WHEN_MOVING.has(k);
}

/**
 * True when my stopped-kind status should clear: I've been moving for
 * MOVING_CLEAR_MS (local clock) and it's at least MIN_STATUS_AGE_MS old
 * (server clock, since `at` is server-stamped).
 */
export function shouldAutoClear(
  s: MemberStatus | null,
  movingSinceMs: number | null,
  nowMs: number,
  serverNowMs: number,
): boolean {
  if (!s || !clearsWhenMoving(s.k) || movingSinceMs == null) return false;
  return nowMs - movingSinceMs >= MOVING_CLEAR_MS && serverNowMs - s.atMs >= MIN_STATUS_AGE_MS;
}

/** "now", "2 min", "1 h": how long ago it was set. */
export function statusAge(atMs: number, serverNowMs: number): string {
  const mins = Math.max(0, Math.floor((serverNowMs - atMs) / 60_000));
  if (mins < 1) return "now";
  if (mins < 60) return `${mins} min`;
  return `${Math.floor(mins / 60)} h`;
}
