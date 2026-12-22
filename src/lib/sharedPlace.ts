// A place shared into Buds from a maps app (Android share sheet). Google
// Maps shares text: the place's name, sometimes its address, and a short
// link (maps.app.goo.gl/...). The link's redirect usually carries the pin.

export interface SharedPlace {
  /** What to call it, and what to search for when there are no coordinates. */
  name: string | null;
  /** The maps link in the text, if it's one we may follow. */
  url: string | null;
}

const URL_RE = /https?:\/\/[^\s<>"]+/i;

/**
 * Only Google's own maps links are ever fetched: the text comes from another
 * app, so any other address in it is ignored.
 */
export function isMapsUrl(raw: string): boolean {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== "https:") return false;
  const host = u.hostname.toLowerCase();
  if (host === "maps.app.goo.gl") return true;
  if (host === "goo.gl") return u.pathname.startsWith("/maps");
  if (/^maps\.google\.(com|[a-z]{2}|co\.[a-z]{2}|com\.[a-z]{2})$/.test(host)) return true;
  return /^(www\.)?google\.(com|[a-z]{2}|co\.[a-z]{2}|com\.[a-z]{2})$/.test(host) && u.pathname.startsWith("/maps");
}

/** The name and link in shared text. */
export function parseSharedText(text: string): SharedPlace {
  const found = text.match(URL_RE)?.[0] ?? null;
  const url = found && isMapsUrl(found) ? found : null;
  const line = text
    .replace(URL_RE, "\n")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l.length > 0);
  return { name: line ? line.slice(0, 80) : null, url };
}

const inRange = (lat: number, lng: number) =>
  Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;

/**
 * The pin in a full Google Maps URL. The place's own coordinates (!3d..!4d..)
 * win over a "lat,lng" query; "@lat,lng" is only where the map was looking,
 * so it's never used as the place.
 */
export function pinFromMapsUrl(raw: string): { lat: number; lng: number } | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  const pins = [...raw.matchAll(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/g)];
  const pin = pins[pins.length - 1];
  if (pin) {
    const [lat, lng] = [Number(pin[1]), Number(pin[2])];
    if (inRange(lat, lng)) return { lat, lng };
  }
  for (const key of ["q", "query", "destination", "ll"]) {
    const m = url.searchParams.get(key)?.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
    if (m && inRange(Number(m[1]), Number(m[2]))) return { lat: Number(m[1]), lng: Number(m[2]) };
  }
  return null;
}

/** The place named in a full Google Maps URL ("/maps/place/Name/..." or "?q=Name, address"). */
export function nameFromMapsUrl(raw: string): string | null {
  try {
    const url = new URL(raw);
    const seg = url.pathname.match(/\/maps\/place\/([^/@]+)/)?.[1];
    const name = seg ? decodeURIComponent(seg.replace(/\+/g, " ")) : url.searchParams.get("q");
    if (!name || /^\s*-?\d+(\.\d+)?\s*,/.test(name)) return null;
    return name.trim().slice(0, 80) || null;
  } catch {
    return null;
  }
}
