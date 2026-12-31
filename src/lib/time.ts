// Clock-skew handling: sender clocks are corrected against the DB clock once
// per snapshot fetch, so `t` in outgoing ticks is comparable across devices.
// Staleness math on the *receiving* side always uses local receive time.

let skewMs = 0;

export function setServerNowMs(serverNowMs: number): void {
  skewMs = serverNowMs - Date.now();
}

export function serverNowMs(): number {
  return Date.now() + skewMs;
}

/** Server-minus-local clock offset; maps a local reading onto the server basis. */
export function serverOffsetMs(): number {
  return skewMs;
}

/** "11:42 PM" (or 23:42), the way the phone writes the time. */
export function clockTime(ms: number): string {
  return new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

/** "Dec 30" (or "30 Dec"), the way the phone writes the day. */
export function dayOf(ms: number): string {
  return new Date(ms).toLocaleDateString([], { day: "numeric", month: "short" });
}

export function formatDurationS(seconds: number): string {
  if (seconds < 60) return "<1 min";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest > 0 ? `${hours} h ${rest} min` : `${hours} h`;
}

export function formatAgo(deltaMs: number): string {
  if (deltaMs < 10_000) return "now";
  if (deltaMs < 60_000) return `${Math.round(deltaMs / 1000)}s ago`;
  if (deltaMs < 3_600_000) return `${Math.round(deltaMs / 60_000)}m ago`;
  return `${Math.round(deltaMs / 3_600_000)}h ago`;
}
