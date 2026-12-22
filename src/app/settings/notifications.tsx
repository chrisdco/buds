import * as Linking from "expo-linking";
import { ScrollView, Text, View } from "react-native";

import { GroupedCard, NavHeader, ToggleRow } from "@/components/layout";
import { Button, Screen } from "@/components/ui";
import { radius, space } from "@/constants/theme";

import { NOTIFY_CATEGORY_LABELS } from "@/events/notifyPrefs";
import { useNotificationAccess } from "@/features/settings/useNotificationAccess";
import { ALL_NOTIFY_CATEGORIES, useSessionStore } from "@/stores/sessionStore";
import { makeStyles, useTypeScale } from "@/theme";

// Alerts while Buds is in the background. If the phone blocks them, that
// comes first: the switches below can't do anything until it's fixed.
export default function NotificationsScreen() {
  const styles = useStyles();
  const ts = useTypeScale();
  const prefs = useSessionStore((s) => s.notifyPrefs);
  const allowed = useNotificationAccess();
  return (
    <Screen>
      <NavHeader title="Notifications" />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        {allowed === false && (
          <View style={styles.blocked} testID="notifications-blocked">
            <Text style={ts.rowTitle}>Your phone is blocking these</Text>
            <Text style={ts.rowSub}>Allow notifications for Buds, then pick the ones you want.</Text>
            <Button label="Open phone settings" size="compact" onPress={() => void Linking.openSettings()} />
          </View>
        )}
        <GroupedCard>
          {ALL_NOTIFY_CATEGORIES.map((c, i) => (
            <ToggleRow
              key={c}
              title={NOTIFY_CATEGORY_LABELS[c]}
              sub={WHEN[c]}
              divider={i < ALL_NOTIFY_CATEGORIES.length - 1}
              value={prefs[c]}
              onChange={(on) => useSessionStore.getState().setNotifyPref(c, on)}
              testID={`app-settings-notify-${c}`}
            />
          ))}
        </GroupedCard>
        <Text style={[ts.meta, styles.note]}>
          These are for when Buds is in the background. While it&apos;s open, alerts always show on screen.
        </Text>
      </ScrollView>
    </Screen>
  );
}

const WHEN = {
  arrivals: "Someone gets there",
  separation: "Someone falls behind or pulls ahead",
  detours: "Someone leaves the route",
  reconnections: "Someone is back online",
} as const;

const useStyles = makeStyles((colors) => ({
  scroll: { paddingTop: space.sm, paddingBottom: space.xl },
  blocked: {
    gap: space.xs,
    padding: space.md,
    marginBottom: space.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceAlt,
  },
  note: { marginTop: space.md, marginHorizontal: space.xs },
}));
