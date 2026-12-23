import { isMapsUrl, nameFromMapsUrl, parseSharedText, pinFromMapsUrl } from "@/lib/sharedPlace";

// Turns text shared from a maps app into something Buds can start a trip
// with: the exact pin when the link carries one, else a search for the name.

export type SharedTarget =
  | { kind: "pin"; lat: number; lng: number; name: string }
  | { kind: "search"; query: string };

const TIMEOUT_MS = 6_000;

/** Follows a short maps link; null when it fails or leaves Google Maps. */
async function expand(url: string): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal });
    let final = res.url || url;
    // In the EU the link may stop at Google's consent page, which carries
    // the real address along.
    const u = new URL(final);
    if (/^consent\.google\./.test(u.hostname)) final = u.searchParams.get("continue") ?? final;
    return isMapsUrl(final) ? final : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function resolveSharedPlace(text: string): Promise<SharedTarget | null> {
  const { name, url } = parseSharedText(text);
  if (url) {
    const full = pinFromMapsUrl(url) ? url : ((await expand(url)) ?? url);
    const label = name ?? nameFromMapsUrl(full);
    const pin = pinFromMapsUrl(full);
    if (pin) return { kind: "pin", ...pin, name: label ?? "Shared place" };
    if (label) return { kind: "search", query: label };
    return null;
  }
  return name ? { kind: "search", query: name } : null;
}
