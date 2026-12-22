import type { TripAlbumPayload } from "@/types/contracts";

// A trip's photos as pure data: what the phone remembers of an album, and
// how a fresh answer from the server changes it.

export interface AlbumPhoto {
  id: string;
  userId: string;
  by: string;
  w: number;
  h: number;
  atMs: number;
}

export interface Album {
  /** When the shared album goes; null while the trip is on. */
  untilMs: number | null;
  /** Photos can still be added and full sizes fetched. */
  open: boolean;
  host: boolean;
  mineMax: number;
  photos: AlbumPhoto[];
  /** Other people's photos already saved to this phone's gallery. */
  saved?: string[];
}

export const DEFAULT_MINE_MAX = 20;
/** Longest side of what's shared, and of the small copy. */
export const FULL_PX = 1600;
export const THUMB_PX = 480;

export const isOpen = (a: Album | undefined, nowMs: number): boolean =>
  a != null && a.open && (a.untilMs == null || a.untilMs > nowMs);

export function fromServer(p: TripAlbumPayload): Album {
  const until = p.until ? Date.parse(p.until) : NaN;
  return {
    untilMs: Number.isFinite(until) ? until : null,
    open: p.open,
    host: p.host,
    mineMax: p.mine_max,
    photos: p.photos.map((x) => ({ id: x.id, userId: x.user_id, by: x.by, w: x.w, h: x.h, atMs: Date.parse(x.at) || 0 })),
  };
}

/**
 * While the album is open the server decides: a photo it no longer lists was
 * taken back or reported, so this phone's copy goes too. Once it has closed
 * the server's empty list means "expired", and the small copies stay.
 * One of yours that finished after we asked isn't in the answer yet: kept.
 */
export function mergeAlbum(prev: Album | undefined, fresh: Album, nowMs: number, askedMs = nowMs): { album: Album; gone: string[] } {
  const next = prev?.saved ? { ...fresh, saved: prev.saved } : fresh;
  if (!isOpen(next, nowMs)) return { album: { ...next, open: false, photos: prev?.photos ?? next.photos }, gone: [] };
  const kept = new Set(next.photos.map((p) => p.id));
  const missing = (prev?.photos ?? []).filter((p) => !kept.has(p.id));
  const late = missing.filter((p) => p.atMs >= askedMs);
  return {
    album: late.length > 0 ? { ...next, photos: [...next.photos, ...late] } : next,
    gone: missing.filter((p) => p.atMs < askedMs).map((p) => p.id),
  };
}

/** Longest side down to `max`, never up. */
export function fitWithin(w: number, h: number, max: number): { width: number; height: number } {
  const k = Math.min(1, max / Math.max(w, h, 1));
  return { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) };
}

export const dayLabel = (ms: number): string => new Date(ms).toLocaleDateString(undefined, { day: "numeric", month: "short" });

/** "12 photos from 4 buds"; just the count when they're all from one person. */
export function countLabel(photos: { userId: string }[]): string {
  const n = photos.length;
  const people = new Set(photos.map((p) => p.userId)).size;
  return `${n} ${n === 1 ? "photo" : "photos"}${people > 1 ? ` from ${people} buds` : ""}`;
}
