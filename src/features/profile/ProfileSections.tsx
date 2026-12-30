import { ScrollView, Text, View } from "react-native";

import { PressScale } from "@/components/PressScale";
import { BudFace } from "@/features/faces/BudFace";
import { colorForUser, space } from "@/constants/theme";

import type { Bud } from "@/lib/tripHistory";
import { makeStyles, useTypeScale } from "@/theme";

const GUTTER = 20; // Screen's horizontal padding

/**
 * People you've shared rooms with, most trips first. Faces ringed in the
 * same hue they get on the map, so a bud looks the same everywhere.
 */
export function BudsRow({ buds, onSelect }: { buds: Bud[]; onSelect: (bud: Bud) => void }) {
  const styles = useStyles();
  const ts = useTypeScale();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.bleed}
      contentContainerStyle={styles.budsRow}
    >
      {buds.map((b) => (
        <PressScale
          key={b.userId}
          style={styles.bud}
          accessibilityRole="button"
          accessibilityLabel={`${b.name}, ${b.trips} ${b.trips === 1 ? "trip" : "trips"} together`}
          testID={`profile-bud-${b.userId}`}
          onPress={() => onSelect(b)}
        >
          <View style={[styles.budRing, { borderColor: colorForUser(b.userId) }]}>
            <BudFace userId={b.userId} name={b.name} size={56} />
          </View>
          <Text style={[ts.rowSub, styles.budName]} numberOfLines={1}>
            {b.name}
          </Text>
          <Text style={ts.meta}>
            {b.trips} {b.trips === 1 ? "trip" : "trips"}
          </Text>
        </PressScale>
      ))}
    </ScrollView>
  );
}

const useStyles = makeStyles((colors) => ({
  bleed: { marginHorizontal: -GUTTER },
  budsRow: { paddingHorizontal: GUTTER, gap: space.md },
  bud: { width: 72, alignItems: "center" },
  budRing: { borderWidth: 2, borderRadius: 32, padding: 2 },
  budName: { color: colors.text, marginTop: space.xs },
}));
