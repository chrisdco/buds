import { supportsAlternateIcons } from "expo-alternate-app-icons";
import { useState } from "react";
import { ScrollView } from "react-native";

import { GroupedCard, GroupLabel, NavHeader, ToggleRow } from "@/components/layout";
import { Pair, type PairPose } from "@/components/Pair";
import { Screen } from "@/components/ui";
import { space } from "@/constants/theme";

import { AppIconPicker } from "@/features/profile/AppIconPicker";
import { ThemePicker } from "@/features/settings/ThemePicker";
import { useSessionStore } from "@/stores/sessionStore";
import { makeStyles } from "@/theme";

// How Buds looks: theme, app icon, and the Pair.
export default function AppearanceScreen() {
  const styles = useStyles();
  const showPair = useSessionStore((s) => s.showPair);
  const [step, setStep] = useState(0);
  return (
    <Screen>
      <NavHeader title="Appearance" />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        <GroupLabel title="Theme" first />
        <ThemePicker />
        {supportsAlternateIcons && (
          <>
            <GroupLabel title="App icon" />
            <AppIconPicker />
          </>
        )}
        <GroupLabel title="Extras" />
        <GroupedCard>
          <ToggleRow
            leading={
              showPair ? (
                <Pair pose={PAIR_TOUR[step]} size={34} onPress={() => setStep((n) => (n + 1) % PAIR_TOUR.length)} />
              ) : undefined
            }
            title="The Pair"
            sub={showPair ? "Tap them to see their moods" : "Two little buds while you wait"}
            a11yLabel="Show the Pair"
            value={showPair}
            onChange={(on) => useSessionStore.getState().setShowPair(on)}
            testID="settings-pair"
          />
        </GroupedCard>
      </ScrollView>
    </Screen>
  );
}

/** Tap the Pair to see what they do. */
const PAIR_TOUR: PairPose[] = ["waiting", "together", "arrived", "over"];

const useStyles = makeStyles(() => ({ scroll: { paddingBottom: space.xl } }));
