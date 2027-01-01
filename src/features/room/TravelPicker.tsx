import { Text, View } from "react-native";

import { Chip } from "@/components/ui";
import { space } from "@/constants/theme";
import { TRAVEL_LABEL, travelIn, TRAVELS, useTravelStore } from "@/lib/travel";
import { makeStyles, useTypeScale } from "@/theme";

/** Car, two-wheeler or on foot: your minutes, and what you are on the map. */
export function TravelPicker({ roomId }: { roomId: string }) {
  const styles = useStyles();
  const ts = useTypeScale();
  const mine = useTravelStore((s) => travelIn(s, roomId));
  return (
    <>
      <View style={styles.chips}>
        {TRAVELS.map((go) => (
          <Chip
            key={go}
            label={TRAVEL_LABEL[go]}
            selected={go === mine}
            testID={`travel-${go}`}
            onPress={() => useTravelStore.getState().choose(go, roomId)}
          />
        ))}
      </View>
      <Text style={[ts.meta, styles.note]}>
        {mine === "walk"
          ? "Walking routes and minutes, for this trip."
          : mine === "two"
            ? "Same roads and minutes as a car. In traffic you may be quicker."
            : "Road routes and minutes, without live traffic."}
      </Text>
    </>
  );
}

const useStyles = makeStyles(() => ({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  note: { marginTop: space.sm },
}));
