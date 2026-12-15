import { Pressable, Text, View } from "react-native";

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
    <Pressable
      style={({ pressed }) => [styles.chip, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
      hitSlop={8}
      onPress={onPress}
    >
      <Text style={styles.chipText}>{label}</Text>
    </Pressable>
  );
}

/**
 * The one thing left on the map for an event: "Stop 2 of 4 · Lunch ›".
 * Quiet stadium pill (Uber "Where to?" shape); tapping opens the itinerary.
 */
export function PlanPill({ top, label, onPress }: { top: number; label: string; onPress: () => void }) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <Pressable
      style={({ pressed }) => [styles.pill, { top }, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`${label}. Open the itinerary`}
      testID="plan-pill"
      onPress={onPress}
    >
      <Text style={styles.pillText} numberOfLines={1}>
        {label}
      </Text>
      <AppSymbol name={icons.chevron} fallback={icons.chevron.fallback} size={14} tintColor={colors.textDim} />
    </Pressable>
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
  pressed: { opacity: 0.7 },
  pill: {
    position: "absolute",
    alignSelf: "center",
    maxWidth: "80%",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: colors.surface,
    borderRadius: radius.full,
    paddingHorizontal: 16,
    minHeight: 40,
  },
  pillText: {
    color: colors.text,
    fontFamily: fontFamily.semiBold,
    fontSize: 14,
    flexShrink: 1,
  },
}));
