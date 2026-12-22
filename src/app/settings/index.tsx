import Constants from "expo-constants";
import { useRouter } from "expo-router";
import { ScrollView, Share, Text, View } from "react-native";

import { GroupedCard, GroupLabel, ListRow, NavHeader, ToggleRow } from "@/components/layout";
import { Pair } from "@/components/Pair";
import { AppSymbol, icons } from "@/components/Symbol";
import { Screen, Segmented } from "@/components/ui";
import { space } from "@/constants/theme";

import { notifySummary } from "@/events/notifyPrefs";
import { useNotificationAccess } from "@/features/settings/useNotificationAccess";
import type { DistanceUnit } from "@/lib/geo";
import { useSessionStore } from "@/stores/sessionStore";
import { useThemeStore } from "@/stores/themeStore";
import { makeStyles, useColors, useTypeScale } from "@/theme";

// Settings: one short page. Each row shows where it stands now, so most
// visits end here; anything with several choices or an explanation has its
// own page (appearance, notifications, privacy, help).
export default function SettingsScreen() {
  const styles = useStyles();
  const colors = useColors();
  const ts = useTypeScale();
  const router = useRouter();
  const theme = useThemeStore((s) => s.pref);
  const units = useSessionStore((s) => s.units);
  const focusShowsMe = useSessionStore((s) => s.focusShowsMe);
  const notifyPrefs = useSessionStore((s) => s.notifyPrefs);
  const allowed = useNotificationAccess();
  const version = Constants.expoConfig?.version ?? "dev";

  return (
    <Screen>
      <NavHeader title="Settings" />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        <GroupedCard>
          <ListRow
            plainIcon
            icon={icons.appearance}
            title="Appearance"
            value={THEME_LABEL[theme]}
            chevron
            divider
            testID="settings-appearance"
            onPress={() => router.push("/settings/appearance")}
          />
          <ListRow
            plainIcon
            icon={icons.bell}
            title="Notifications"
            value={allowed === false ? "Blocked" : notifySummary(notifyPrefs)}
            chevron
            testID="settings-notifications"
            onPress={() => router.push("/settings/notifications")}
          />
        </GroupedCard>

        <GroupLabel title="Map" />
        <GroupedCard>
          <ListRow
            plainIcon
            icon={icons.distance}
            title="Distance"
            divider
            trailing={
              <Segmented<DistanceUnit>
                compact
                options={UNITS}
                value={units}
                onChange={(u) => useSessionStore.getState().setUnits(u)}
                testID="profile-units"
              />
            }
          />
          <ToggleRow
            leading={<AppSymbol name={icons.trips} fallback={icons.trips.fallback} size={24} tintColor={colors.text} />}
            title="Show my route in Focus"
            sub="Faintly, while you focus on someone"
            value={focusShowsMe}
            onChange={(on) => useSessionStore.getState().setFocusShowsMe(on)}
            testID="profile-focus-me"
          />
        </GroupedCard>

        <GroupLabel title="Privacy and help" />
        <GroupedCard>
          <ListRow
            plainIcon
            icon={icons.shield}
            title="Privacy and data"
            chevron
            divider
            testID="settings-privacy"
            onPress={() => router.push("/settings/privacy")}
          />
          <ListRow
            plainIcon
            icon={icons.help}
            title="Help"
            chevron
            testID="settings-help"
            onPress={() => router.push("/settings/help")}
          />
        </GroupedCard>

        <GroupLabel title="Buds" />
        <GroupedCard>
          <ListRow
            plainIcon
            icon={icons.share}
            title="Tell a friend"
            chevron
            divider
            testID="profile-share-app"
            onPress={() =>
              void Share.share({
                message: "I use Buds to see my group live on one map during trips: https://github.com/chrisdco/buds",
              })
            }
          />
          <ListRow
            plainIcon
            icon={icons.feedback}
            title="Send feedback"
            chevron
            testID="settings-feedback"
            onPress={() => void Share.share({ message: `Buds feedback (v${version}):\n` })}
          />
        </GroupedCard>

        <View style={styles.footer}>
          <Pair pose="together" size={26} />
          <Text style={ts.meta}>Buds {version}</Text>
        </View>
      </ScrollView>
    </Screen>
  );
}

const THEME_LABEL = { system: "System", light: "Light", dark: "Dark" } as const;

const UNITS = [
  { value: "km", label: "km" },
  { value: "mi", label: "mi" },
] as const;

const useStyles = makeStyles(() => ({
  scroll: { paddingTop: space.sm, paddingBottom: space.xl },
  footer: { alignItems: "center", gap: space.sm, marginTop: space.xl },
}));
