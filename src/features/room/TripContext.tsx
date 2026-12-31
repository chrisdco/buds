import { Text, View } from "react-native";

import { PressScale } from "@/components/PressScale";
import { AppSymbol, icons } from "@/components/Symbol";
import { radius, space } from "@/constants/theme";
import { fontFamily } from "@/constants/fonts";
import { makeStyles, useColors, useTypeScale } from "@/theme";

// What the group is doing right now, at the top of the room sheet (design
// option B, docs/design.md "Trip context"): a regroup stop, an event leg and
// its leave-by. It lives in the sheet's peek, Google Maps style, so the map
// stays clear; the sheet's one pinned button carries the main action
// (Continue, Next stop) and this block only offers quiet secondary ones.

export interface ContextChip {
  label: string;
  testID: string;
  onPress: () => void;
}

export function TripContext({
  kicker,
  title,
  sub,
  chips,
}: {
  /** Small line above: "Regroup at Shell · 2 of 5 there". */
  kicker?: string | null;
  /** The deciding line: "Leave by 12:05". */
  title: string;
  sub?: string | null;
  chips?: ContextChip[];
}) {
  const styles = useStyles();
  const ts = useTypeScale();
  return (
    <View style={styles.wrap} accessibilityLiveRegion="polite" testID="trip-context">
      {kicker ? (
        <Text style={[ts.meta, styles.kicker]} numberOfLines={1}>
          {kicker}
        </Text>
      ) : null}
      <Text style={ts.value} numberOfLines={1}>
        {title}
      </Text>
      {sub ? (
        <Text style={ts.rowSub} numberOfLines={1}>
          {sub}
        </Text>
      ) : null}
      {chips && chips.length > 0 ? (
        <View style={styles.chips}>
          {chips.map((c) => (
            <ActionChip key={c.testID} {...c} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

/**
 * Quiet secondary action: a stadium chip (one pill language with the map
 * chips). 40dp tall with slop to 56dp, over the 48dp touch minimum.
 */
export function ActionChip({ label, testID, onPress }: ContextChip) {
  const styles = useStyles();
  return (
    <PressScale
      style={styles.chip}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
      hitSlop={8}
      onPress={onPress}
    >
      <Text style={styles.chipText}>{label}</Text>
    </PressScale>
  );
}

/**
 * An event's current stop, in one bar beside the back circle: "Stop 2 of 4"
 * over the place (Uber "Where to?" shape). The only place on the map that
 * names it; tapping opens the itinerary.
 */
export function PlanBar({
  top,
  kicker,
  label,
  onPress,
}: {
  top: number;
  kicker: string;
  label: string;
  onPress: () => void;
}) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <PressScale
      style={[styles.bar, { top }]}
      accessibilityRole="button"
      accessibilityLabel={`${kicker}, ${label}. Open the itinerary`}
      testID="plan-pill"
      onPress={onPress}
    >
      <View style={styles.barTexts}>
        <Text style={styles.barKicker} numberOfLines={1}>
          {kicker}
        </Text>
        <Text style={styles.barText} numberOfLines={1}>
          {label}
        </Text>
      </View>
      <AppSymbol name={icons.chevron} fallback={icons.chevron.fallback} size={14} tintColor={colors.textDim} />
    </PressScale>
  );
}

/** Ride along: who you're behind, and the way out. Same bar, same place as the plan. */
export function RideBar({ top, kicker, label, onEnd }: { top: number; kicker: string; label: string; onEnd: () => void }) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <PressScale
      style={[styles.bar, { top }]}
      accessibilityRole="button"
      accessibilityLabel={`${kicker}, ${label}. Back to the whole map`}
      testID="ride-bar"
      onPress={onEnd}
    >
      <View style={styles.barTexts}>
        <Text style={styles.barKicker} numberOfLines={1}>
          {kicker}
        </Text>
        <Text style={styles.barText} numberOfLines={1}>
          {label}
        </Text>
      </View>
      <AppSymbol name={icons.close} fallback={icons.close.fallback} size={18} tintColor={colors.text} />
    </PressScale>
  );
}

const useStyles = makeStyles((colors) => ({
  wrap: {
    paddingBottom: space.md,
    marginBottom: space.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    gap: 2,
  },
  kicker: { marginBottom: 2 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space.sm, marginTop: space.sm },
  chip: {
    borderRadius: radius.full,
    backgroundColor: colors.surfaceAlt,
    paddingHorizontal: 14,
    minHeight: 40,
    justifyContent: "center",
  },
  chipText: {
    color: colors.text,
    fontFamily: fontFamily.semiBold,
    fontSize: 14,
  },
  // Between the back circle (16 + 48) and the map's attribution button.
  bar: {
    position: "absolute",
    left: 76,
    right: 56,
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: colors.floating,
    elevation: 6,
    borderRadius: 24,
    paddingHorizontal: 18,
    paddingVertical: 5,
  },
  barTexts: { flex: 1 },
  barKicker: { color: colors.textDim, fontFamily: fontFamily.regular, fontSize: 12, lineHeight: 16 },
  barText: { color: colors.text, fontFamily: fontFamily.semiBold, fontSize: 15, lineHeight: 20 },
}));
