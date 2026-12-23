// Hold to talk: one short recording, sent whole over the room's channel when
// you let go. Nothing is stored on a server, so whoever isn't connected at
// that moment doesn't get it.

/** Longest message. At 24 kbps about 60 KB as text; a channel message may be 256 KB. */
export const MAX_MS = 15_000;
/** Shorter than this was a tap, not a message. */
export const MIN_MS = 600;
const MAX_CHARS = 180_000;

export interface Clip {
  id: string;
  userId: string;
  ms: number;
  /** The m4a file, base64. */
  data: string;
}

/** Anything can arrive from another phone: take it only if it's a short m4a. */
export function readClip(evt: Record<string, unknown>): Clip | null {
  const { u, id, ms, d } = evt;
  if (typeof u !== "string" || typeof id !== "string" || id.length === 0 || id.length > 64) return null;
  if (typeof ms !== "number" || !(ms > 0) || ms > MAX_MS + 1_000) return null;
  if (typeof d !== "string" || d.length < 64 || d.length > MAX_CHARS || !/^[A-Za-z0-9+/]+={0,2}$/.test(d)) return null;
  // Bytes 4 to 7 of every m4a.
  if (atob(d.slice(0, 12)).slice(4, 8) !== "ftyp") return null;
  return { id, userId: u, ms, data: d };
}

/** "4 s", never "0 s". */
export function clipLength(ms: number): string {
  return `${Math.max(1, Math.round(ms / 1000))} s`;
}
