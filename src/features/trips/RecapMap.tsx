import { Camera, GeoJSONSource, Layer, Map } from "@maplibre/maplibre-react-native";
import { useMemo } from "react";
import { StyleSheet, View } from "react-native";

import { useTripReplay } from "./useTripReplay";

import { radius } from "@/constants/theme";
import { recapBounds } from "@/lib/tripRecap";
import type { TripTrack } from "@/lib/tripTrack";
import { basemapStyle } from "@/services/map/basemap";
import { useColors, useScheme } from "@/theme";

// The recap's picture: your path and where you were going, framed to fit.
// A still map: no gestures, no attribution clutter beyond the (i) button.
// With `replayAs`, a button drives your car along it (docs/car-view.md).

export function RecapMap({
  track,
  dest,
  color,
  height = 200,
  replayAs,
}: {
  /** Your user id: offers the replay, in your vehicle and color. */
  replayAs?: string | null;
  track: TripTrack | null;
  dest: { lat: number; lng: number } | null;
  color: string;
  height?: number;
}) {
  const colors = useColors();
  const scheme = useScheme();
  const bounds = useMemo(() => recapBounds(track, dest), [track, dest]);
  const path = useMemo(
    () => ({
      type: "FeatureCollection" as const,
      features:
        track && track.pts.length >= 2
          ? [
              {
                type: "Feature" as const,
                properties: {},
                geometry: { type: "LineString" as const, coordinates: track.pts.map(([lat, lng]) => [lng, lat]) },
              },
            ]
          : [],
    }),
    [track],
  );
  const points = useMemo(() => {
    const features: { type: "Feature"; properties: { kind: string }; geometry: { type: "Point"; coordinates: number[] } }[] =
      [];
    const start = track?.pts[0];
    if (start && track && track.pts.length >= 2) {
      features.push({ type: "Feature", properties: { kind: "start" }, geometry: { type: "Point", coordinates: [start[1], start[0]] } });
    }
    if (dest) {
      features.push({ type: "Feature", properties: { kind: "dest" }, geometry: { type: "Point", coordinates: [dest.lng, dest.lat] } });
    }
    return { type: "FeatureCollection" as const, features };
  }, [track, dest]);

  const replay = useTripReplay(track, replayAs ?? null);

  if (!bounds) return null;
  return (
    <View style={[styles.frame, { height, backgroundColor: colors.surface }]} testID="recap-map">
      <Map
        style={StyleSheet.absoluteFill}
        mapStyle={basemapStyle(scheme)}
        logo={false}
        attributionPosition={{ bottom: 6, right: 6 }}
        dragPan={false}
        touchZoom={false}
        doubleTapZoom={false}
        doubleTapHoldZoom={false}
        touchRotate={false}
        touchPitch={false}
      >
        <Camera initialViewState={{ bounds, padding: { top: 28, right: 28, bottom: 28, left: 28 } }} maxZoom={16} />
        <GeoJSONSource id="recap-path" data={path}>
          <Layer
            type="line"
            id="recap-path-casing"
            layout={{ "line-cap": "round", "line-join": "round" }}
            paint={{ "line-color": colors.text, "line-width": 7, "line-opacity": 0.25 }}
          />
          <Layer
            type="line"
            id="recap-path-core"
            layout={{ "line-cap": "round", "line-join": "round" }}
            paint={{ "line-color": color, "line-width": 4 }}
          />
        </GeoJSONSource>
        <GeoJSONSource id="recap-points" data={points}>
          <Layer
            type="circle"
            id="recap-point"
            paint={{
              "circle-radius": ["match", ["get", "kind"], "dest", 7, 5],
              "circle-color": ["match", ["get", "kind"], "dest", colors.text, color],
              "circle-stroke-color": colors.bg,
              "circle-stroke-width": 2,
            }}
          />
        </GeoJSONSource>
        {replay.layer}
      </Map>
      {replay.button}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { borderRadius: radius.lg, overflow: "hidden" },
});
