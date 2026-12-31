import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";

import { PressScale } from "@/components/PressScale";
import { AppSymbol, icons } from "@/components/Symbol";
import { pointOn, turnToward } from "@/features/map/drive";
import type { LngLat } from "@/features/map/glide";
import { Vehicle, vehicleImage, VehicleImages } from "@/features/map/VehicleLayer";
import { useTravelStore } from "@/lib/travel";
import type { TripTrack } from "@/lib/tripTrack";
import { useColors } from "@/theme";

// The trip again in a few seconds: your car driving the path it took. Your
// own path only, from this phone. It runs at one steady speed, because the
// path keeps places and not times, so it says nothing about how fast you went.

const MIN_MS = 5_000;
const MAX_MS = 14_000;
/** A minute-long drive is quick, a long day takes the full time. */
const MS_PER_KM = 250;
const FRAME_MS = 33;

export function replayMs(distM: number): number {
  return Math.min(MAX_MS, Math.max(MIN_MS, (distM / 1000) * MS_PER_KM));
}

export function useTripReplay(
  track: TripTrack | null,
  userId: string | null,
): { layer: ReactNode; button: ReactNode } {
  const colors = useColors();
  const reduceMotion = useReducedMotion();
  const vehicle = useTravelStore((s) => s.vehicle);
  const path = useMemo<LngLat[]>(() => (track?.pts ?? []).map(([lat, lng]) => [lng, lat]), [track]);
  const [car, setCar] = useState<{ at: LngLat; bearing: number } | null>(null);
  const [done, setDone] = useState(true);
  const raf = useRef(0);
  const stop = useCallback(() => {
    cancelAnimationFrame(raf.current);
    setCar(null);
  }, []);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const play = useCallback(() => {
    cancelAnimationFrame(raf.current);
    const total = replayMs(track?.distM ?? 0);
    const start = Date.now();
    let last = 0;
    let bearing = pointOn(path, 0).bearing ?? 0;
    const step = () => {
      const now = Date.now();
      const t = (now - start) / total;
      if (now - last >= FRAME_MS || t >= 1) {
        last = now;
        const p = pointOn(path, Math.min(1, t));
        if (p.bearing != null) bearing = turnToward(bearing, p.bearing, 0.25);
        setCar({ at: p.at, bearing });
      }
      // Stays parked at the end; play drives it again.
      if (t < 1) raf.current = requestAnimationFrame(step);
      else setDone(true);
    };
    setDone(false);
    step();
  }, [path, track]);

  if (!userId || path.length < 2 || reduceMotion) return { layer: null, button: null };
  const icon = done ? icons.play : icons.stop;
  return {
    layer: (
      <>
        <VehicleImages />
        {car && <Vehicle id="replay" image={vehicleImage(userId, vehicle)} lngLat={car.at} bearing={Math.round(car.bearing)} />}
      </>
    ),
    button: (
      <View style={styles.spot} pointerEvents="box-none">
        <PressScale
          style={[styles.button, { backgroundColor: colors.floating }]}
          accessibilityRole="button"
          accessibilityLabel={done ? "Replay your trip" : "Stop the replay"}
          testID="recap-replay"
          hitSlop={8}
          onPress={() => {
            if (done) return play();
            setDone(true);
            stop();
          }}
        >
          <AppSymbol name={icon} fallback={icon.fallback} size={24} tintColor={colors.text} />
        </PressScale>
      </View>
    ),
  };
}

const styles = StyleSheet.create({
  spot: { position: "absolute", left: 10, bottom: 10 },
  button: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", elevation: 3 },
});
