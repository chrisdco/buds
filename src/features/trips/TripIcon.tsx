import { Text, View } from "react-native";

import { IconTile } from "@/components/layout";
import { PressScale } from "@/components/PressScale";
import { AppSymbol, icons } from "@/components/Symbol";
import { radius, space } from "@/constants/theme";
import { TRIP_EMOJI, knownEmoji } from "@/lib/tripEmoji";
import { MODE_OPTIONS } from "@/modes/modeOptions";
import { makeStyles, useColors } from "@/theme";
import type { RoomMode } from "@/types/contracts";

/** An emoji centered in its box; it doesn't grow with text size, like the icons. */
function Emoji({ children }: { children: string }) {
  const styles = useStyles();
  return (
    <Text style={styles.emoji} allowFontScaling={false} accessible={false}>
      {children}
    </Text>
  );
}

/** A trip's tile: the emoji the host picked, else its type's icon. */
export function TripIcon({ emoji, mode }: { emoji?: string | null; mode?: RoomMode }) {
  const known = knownEmoji(emoji);
  return (
    <IconTile icon={MODE_OPTIONS.find((m) => m.id === mode)?.icon ?? icons.group}>
      {known ? <Emoji>{known}</Emoji> : undefined}
    </IconTile>
  );
}

/** Pick a trip's icon. The first tile is the default for the trip type. */
export function TripIconPicker({
  value,
  mode,
  onChange,
}: {
  value: string | null;
  mode: RoomMode;
  onChange: (emoji: string | null) => void;
}) {
  const styles = useStyles();
  const colors = useColors();
  const icon = MODE_OPTIONS.find((m) => m.id === mode)?.icon ?? icons.group;
  return (
    <View style={styles.grid} accessibilityRole="radiogroup" testID="trip-icon-picker">
      <PressScale
        style={[styles.cell, value === null && styles.picked]}
        accessibilityRole="radio"
        accessibilityState={{ checked: value === null }}
        accessibilityLabel="Default icon"
        testID="trip-icon-default"
        onPress={() => onChange(null)}
      >
        <AppSymbol name={icon} fallback={icon.fallback} size={20} tintColor={colors.text} />
      </PressScale>
      {TRIP_EMOJI.map((e) => (
        <PressScale
          key={e.emoji}
          style={[styles.cell, value === e.emoji && styles.picked]}
          accessibilityRole="radio"
          accessibilityState={{ checked: value === e.emoji }}
          accessibilityLabel={e.name}
          testID={`trip-icon-${e.name}`}
          onPress={() => onChange(e.emoji)}
        >
          <Emoji>{e.emoji}</Emoji>
        </PressScale>
      ))}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  emoji: { fontSize: 20, lineHeight: 26, color: colors.text, textAlign: "center" },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: space.sm + 2 },
  // Border always laid out, so picking never shifts the grid.
  cell: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    borderWidth: 2,
    borderColor: "transparent",
    backgroundColor: colors.surfaceAlt,
    alignItems: "center",
    justifyContent: "center",
  },
  picked: { borderColor: colors.text },
}));
