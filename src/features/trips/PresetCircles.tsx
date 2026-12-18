import { memo } from "react";
import { Pressable, Text, View, useWindowDimensions } from "react-native";

import { fitWidth } from "@/components/illustrations/scene";
import { AppSymbol, type AppSymbolName } from "@/components/Symbol";
import { radius, space } from "@/constants/theme";
import { fontFamily } from "@/constants/fonts";
import { TRIP_PRESETS, type TripPreset, type TripPresetId } from "@/lib/tripPresets";
import { makeStyles, useColors } from "@/theme";

// Uber "For you" grid: four circles per row, wrapping, one-word label under
// each and an optional badge overlapping the top edge. Trip presets render
// their whole figure, fitted and centered; shortcut tiles (join, scan, new room…) render an icon. Circles
// size to the screen so four always fit. testIDs stable for the e2e tests.

const GUTTER = 20; // Screen's horizontal padding
const GAP = 12;
const COLUMNS = 4;

export interface ForYouTile {
  key: string;
  title: string;
  icon: AppSymbolName & { fallback: string };
  badge?: string;
  a11yHint?: string;
  testID: string;
  onPress: () => void;
}

/** Share of the diameter the figure may fill (the scene PNGs carry a
 * small built-in margin, so the drawn figure lands near 74%). */
const ART_FILL = 0.8;

function PresetArtInner({ preset, size }: { preset: TripPreset; size: number }) {
  const styles = useStyles();
  const { art: Art } = preset;
  const box = size * ART_FILL;
  const w = fitWidth(Art, box, box);
  return (
    <View style={[styles.circle, styles.center, { width: size, height: size, borderRadius: size / 2 }]}>
      <Art width={w} />
    </View>
  );
}

// Presets are module constants (stable identity), so memo holds across
// refetches — the art mounts once and never re-executes.
const PresetArt = memo(PresetArtInner);

function Cell({
  size,
  title,
  badge,
  a11yLabel,
  a11yHint,
  testID,
  onPress,
  children,
}: {
  size: number;
  title: string;
  badge?: string;
  a11yLabel: string;
  a11yHint?: string;
  testID: string;
  onPress: () => void;
  children: React.ReactNode;
}) {
  const styles = useStyles();
  return (
    <Pressable
      style={({ pressed }) => [styles.cell, { width: size }, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={a11yLabel}
      accessibilityHint={a11yHint}
      testID={testID}
      hitSlop={4}
      onPress={onPress}
    >
      <View>
        {children}
        {badge && (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{badge}</Text>
          </View>
        )}
      </View>
      <Text style={styles.label} numberOfLines={1}>
        {title}
      </Text>
    </Pressable>
  );
}

export function PresetCircles({
  onSelect,
  extras = [],
}: {
  onSelect: (id: TripPresetId) => void;
  /** Shortcut tiles appended after the presets (Uber's Reserve / Rentals). */
  extras?: ForYouTile[];
}) {
  const styles = useStyles();
  const colors = useColors();
  const { width } = useWindowDimensions();
  const size = Math.floor((width - GUTTER * 2 - GAP * (COLUMNS - 1)) / COLUMNS);
  return (
    <View style={styles.grid}>
      {TRIP_PRESETS.map((preset) => (
        <Cell
          key={preset.id}
          size={size}
          title={preset.short}
          badge={preset.badge}
          a11yLabel={`Start a ${preset.title} trip`}
          a11yHint={preset.blurb}
          testID={`trips-template-${preset.id}`}
          onPress={() => onSelect(preset.id)}
        >
          <PresetArt preset={preset} size={size} />
        </Cell>
      ))}
      {extras.map((t) => (
        <Cell
          key={t.key}
          size={size}
          title={t.title}
          badge={t.badge}
          a11yLabel={t.title}
          a11yHint={t.a11yHint}
          testID={t.testID}
          onPress={t.onPress}
        >
          <View style={[styles.circle, styles.center, { width: size, height: size, borderRadius: size / 2 }]}>
            <AppSymbol name={t.icon} fallback={t.icon.fallback} size={Math.round(size * 0.36)} tintColor={colors.text} />
          </View>
        </Cell>
      ))}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  grid: { flexDirection: "row", flexWrap: "wrap", columnGap: GAP, rowGap: space.lg },
  cell: { alignItems: "center" },
  pressed: { opacity: 0.75 },
  circle: { overflow: "hidden", backgroundColor: colors.surfaceAlt },
  center: { alignItems: "center", justifyContent: "center" },
  // Uber's Promo pill: overlaps the circle's top edge, functional red.
  badge: {
    position: "absolute",
    top: -8,
    alignSelf: "center",
    backgroundColor: colors.danger,
    borderRadius: radius.sm,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  badgeText: { color: colors.onStatus, fontSize: 12, fontFamily: fontFamily.semiBold },
  label: {
    color: colors.text,
    fontSize: 15,
    fontFamily: fontFamily.medium,
    marginTop: space.sm,
    textAlign: "center",
  },
}));
