import type { RouteProfile } from "@/lib/travel";
import type { RouteStep } from "@/types/contracts";

export interface LatLng {
  lat: number;
  lng: number;
}

export type RouteFetcher = (
  from: LatLng,
  to: LatLng,
  signal: AbortSignal,
  /** Missing = by road. */
  profile?: RouteProfile,
) => Promise<{
  coords: [number, number][]; // GeoJSON lnglat order
  distanceM: number;
  durationS: number;
  steps?: RouteStep[];
}>;
