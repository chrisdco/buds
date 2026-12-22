// Maps alert ids to user-facing notification categories (settings toggles).
// Foreground toasts always show; categories gate background OS notifications.

export type NotifyCategory = "arrivals" | "separation" | "detours" | "reconnections" | "other";

export function alertCategory(id: string): NotifyCategory {
  if (id.startsWith("arrive:")) return "arrivals";
  if (id.startsWith("sep:") || id.startsWith("breakaway:")) return "separation";
  if (id.startsWith("evt-dev-")) return "detours";
  if (id.startsWith("evt-rejoin-")) return "reconnections";
  return "other";
}

export const NOTIFY_CATEGORY_LABELS: Record<Exclude<NotifyCategory, "other">, string> = {
  arrivals: "Arrivals",
  separation: "Separation alerts",
  detours: "Detours",
  reconnections: "Reconnects",
};

/** The Settings row's value: "On", "Off", or how many of them. */
export function notifySummary(prefs: Record<Exclude<NotifyCategory, "other">, boolean>): string {
  const all = Object.values(prefs);
  const on = all.filter(Boolean).length;
  return on === all.length ? "On" : on === 0 ? "Off" : `${on} of ${all.length}`;
}
