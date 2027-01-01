import { GeoJSONSource, Images, Layer } from "@maplibre/maplibre-react-native";
import { memo, useMemo } from "react";

import { colorForUser, memberPalette } from "@/constants/theme";
import type { Travel } from "@/lib/travel";

import type { LngLat } from "./glide";

// People as the car or scooter they travel in, seen from above and lying on
// the map: it turns and tilts with the map, which a normal marker can't.
// Pictures come from scripts/render-vehicles.mjs, one per member color.

/* eslint-disable @typescript-eslint/no-require-imports */
const IMAGES = {
  "car-0": require("../../../assets/map/vehicles/car-0.png"),
  "car-1": require("../../../assets/map/vehicles/car-1.png"),
  "car-2": require("../../../assets/map/vehicles/car-2.png"),
  "car-3": require("../../../assets/map/vehicles/car-3.png"),
  "car-4": require("../../../assets/map/vehicles/car-4.png"),
  "car-5": require("../../../assets/map/vehicles/car-5.png"),
  "car-6": require("../../../assets/map/vehicles/car-6.png"),
  "car-7": require("../../../assets/map/vehicles/car-7.png"),
  "car-8": require("../../../assets/map/vehicles/car-8.png"),
  "car-9": require("../../../assets/map/vehicles/car-9.png"),
  "two-0": require("../../../assets/map/vehicles/two-0.png"),
  "two-1": require("../../../assets/map/vehicles/two-1.png"),
  "two-2": require("../../../assets/map/vehicles/two-2.png"),
  "two-3": require("../../../assets/map/vehicles/two-3.png"),
  "two-4": require("../../../assets/map/vehicles/two-4.png"),
  "two-5": require("../../../assets/map/vehicles/two-5.png"),
  "two-6": require("../../../assets/map/vehicles/two-6.png"),
  "two-7": require("../../../assets/map/vehicles/two-7.png"),
  "two-8": require("../../../assets/map/vehicles/two-8.png"),
  "two-9": require("../../../assets/map/vehicles/two-9.png"),
};
/* eslint-enable @typescript-eslint/no-require-imports */

/** Once per map, before any vehicle. */
export const VehicleImages = memo(function VehicleImages() {
  return <Images images={IMAGES} />;
});

export function vehicleImage(userId: string, go: Exclude<Travel, "walk">): string {
  return `${go}-${Math.max(0, memberPalette.indexOf(colorForUser(userId)))}`;
}

export function Vehicle({
  id,
  image,
  lngLat,
  bearing,
  faded,
}: {
  id: string;
  image: string;
  lngLat: LngLat;
  bearing: number;
  faded?: boolean;
}) {
  const [lng, lat] = lngLat;
  const data = useMemo(
    () => ({
      type: "Feature" as const,
      properties: { bearing },
      geometry: { type: "Point" as const, coordinates: [lng, lat] },
    }),
    [lng, lat, bearing],
  );
  return (
    <GeoJSONSource id={`vehicle-${id}`} data={data}>
      <Layer
        type="symbol"
        id={`vehicle-${id}-icon`}
        layout={{
          "icon-image": image,
          "icon-size": ["interpolate", ["linear"], ["zoom"], 10, 0.6, 16, 1],
          "icon-rotate": ["get", "bearing"],
          "icon-rotation-alignment": "map",
          "icon-pitch-alignment": "map",
          "icon-allow-overlap": true,
          "icon-ignore-placement": true,
        }}
        paint={{ "icon-opacity": faded ? 0.5 : 1 }}
      />
    </GeoJSONSource>
  );
}
