import AsyncStorage from "@react-native-async-storage/async-storage";

// Did the phone really keep sharing while Buds was off screen? Some phones
// pause or close apps to save battery whatever the app does, so instead of
// guessing by brand we measure: the longest silence between location fixes
// from leaving Buds to coming back. Kept on disk too, because the worst case
// is the phone closing Buds completely.

const KEY = "buds.sharingAway";
const SAVE_EVERY_MS = 60_000;
/** Shorter silences happen in tunnels and car parks. */
export const GAP_MS = 3 * 60_000;
/** Older than this is a trip nobody was on any more, not a pause. */
const MAX_GAP_MS = 6 * 3_600_000;

interface Away {
  roomId: string;
  lastMs: number;
  longestMs: number;
}

let away: Away | null = null;
let savedAtMs = 0;

function save(nowMs: number): void {
  savedAtMs = nowMs;
  if (away) void AsyncStorage.setItem(KEY, JSON.stringify(away)).catch(() => {});
}

/** Buds left the screen while sharing. */
export function markAway(roomId: string, nowMs = Date.now()): void {
  away = { roomId, lastMs: nowMs, longestMs: 0 };
  save(nowMs);
}

/** A location arrived while off screen (called from the background task). */
export function noteFix(nowMs = Date.now()): void {
  if (!away) return;
  away = { ...away, lastMs: nowMs, longestMs: Math.max(away.longestMs, nowMs - away.lastMs) };
  if (nowMs - savedAtMs >= SAVE_EVERY_MS) save(nowMs);
}

function parse(raw: string | null): Away | null {
  try {
    const v = raw ? (JSON.parse(raw) as Partial<Away>) : null;
    return v && typeof v.roomId === "string" && Number.isFinite(v.lastMs) && Number.isFinite(v.longestMs)
      ? (v as Away)
      : null;
  } catch {
    return null;
  }
}

/** Back on screen: the longest silence worth mentioning, or null. Starts over. */
export async function takeGap(roomId: string, nowMs = Date.now()): Promise<number | null> {
  const mem = away;
  away = null;
  const stored = mem ?? parse(await AsyncStorage.getItem(KEY).catch(() => null));
  void AsyncStorage.removeItem(KEY).catch(() => {});
  if (!stored || stored.roomId !== roomId) return null;
  const gap = Math.max(stored.longestMs, nowMs - stored.lastMs);
  return gap >= GAP_MS && gap <= MAX_GAP_MS ? gap : null;
}

/** Left the room, or sharing stopped on purpose: silence is expected. */
export function forgetAway(): void {
  away = null;
  void AsyncStorage.removeItem(KEY).catch(() => {});
}

/**
 * Where each maker hides the switch that stops it closing apps. Null for
 * phones where Android's own battery question is enough. Menu names move
 * between versions, so callers say "look for".
 */
export function makerTip(maker: string | null | undefined): string | null {
  const m = (maker ?? "").toLowerCase();
  if (/xiaomi|redmi|poco/.test(m)) return "Turn on Autostart, then set Battery saver to No restrictions.";
  if (/oppo|realme|oneplus/.test(m)) return "Open Battery usage, then allow background activity and auto launch.";
  if (/vivo|iqoo/.test(m)) return "Open Battery, then allow background power use. Also allow Autostart.";
  if (/samsung/.test(m)) return "Open Battery and choose Unrestricted.";
  if (/huawei|honor/.test(m)) return "Open Battery, then App launch, and switch Buds to manage manually.";
  return null;
}
