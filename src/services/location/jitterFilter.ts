import { haversineMeters } from "@/lib/geo";

export interface Fix {
  lat: number;
  lng: number;
  accuracy?: number;
  heading?: number;
  speed?: number;
  atMs: number;
}

const MAX_ACCURACY_M = 100;
const MAX_PLAUSIBLE_SPEED_MS = 70; // ~250 km/h: anything faster is GPS teleport
// A lone teleport is noise, but several fixes in a row that agree with each
// other mean the anchor was wrong (a stale cached fix, a cold GPS start):
// move the anchor instead of hiding the real position for minutes.
const REANCHOR_AFTER = 3;
const REANCHOR_CLUSTER_M = 100;

/**
 * Rejects implausible fixes: poor accuracy, out-of-order timestamps, and
 * teleports (implied speed beyond anything a road vehicle does). A run of
 * REANCHOR_AFTER rejected teleports that sit together re-anchors the filter.
 */
export function createJitterFilter(): (fix: Fix) => Fix | null {
  let lastAccepted: Fix | null = null;
  let candidate: Fix | null = null;
  let candidateCount = 0;

  return (fix) => {
    if (fix.accuracy != null && fix.accuracy > MAX_ACCURACY_M) return null;

    if (lastAccepted) {
      const dtS = (fix.atMs - lastAccepted.atMs) / 1000;
      if (dtS <= 0) return null;
      const distM = haversineMeters(lastAccepted.lat, lastAccepted.lng, fix.lat, fix.lng);
      if (distM / dtS > MAX_PLAUSIBLE_SPEED_MS) {
        const agrees =
          candidate != null &&
          fix.atMs > candidate.atMs &&
          haversineMeters(candidate.lat, candidate.lng, fix.lat, fix.lng) <= REANCHOR_CLUSTER_M;
        candidateCount = agrees ? candidateCount + 1 : 1;
        candidate = fix;
        if (candidateCount < REANCHOR_AFTER) return null;
      }
    }

    candidate = null;
    candidateCount = 0;
    lastAccepted = fix;
    return fix;
  };
}
