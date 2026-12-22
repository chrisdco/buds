import Constants from "expo-constants";
import { supportsAlternateIcons } from "expo-alternate-app-icons";
import { useFocusEffect, useRouter } from "expo-router";
import * as Linking from "expo-linking";
import * as Notifications from "expo-notifications";
import { useCallback, useState } from "react";
import { ScrollView, Share, Switch, Text } from "react-native";

import { GroupedCard, ListRow, NavHeader, SectionHeader } from "@/components/layout";
import { Pair, type PairPose } from "@/components/Pair";
import { icons } from "@/components/Symbol";
import { ErrorText, Screen, Segmented } from "@/components/ui";
import { space } from "@/constants/theme";

import { NOTIFY_CATEGORY_LABELS } from "@/events/notifyPrefs";
import { AppIconPicker } from "@/features/profile/AppIconPicker";
import { wipePhone } from "@/lib/wipePhone";
import { roomsRpc } from "@/services/rpc/rooms";
import { useBudsStore } from "@/stores/budsStore";
import { ALL_NOTIFY_CATEGORIES, useSessionStore } from "@/stores/sessionStore";
import { useThemeStore, type ThemePref } from "@/stores/themeStore";
import { useUiStore } from "@/stores/uiStore";
import { makeStyles, useColors, useTypeScale } from "@/theme";

// App settings (stack page, no tabs per law 12), most-used first: look,
// map, notifications, then data, help and support. Profile keeps only the
// "you" bits (name, face, saved places).
export default function SettingsScreen() {
  const styles = useStyles();
  const colors = useColors();
  const ts = useTypeScale();
  const router = useRouter();
  const notifyPrefs = useSessionStore((s) => s.notifyPrefs);
  const units = useSessionStore((s) => s.units);
  const focusShowsMe = useSessionStore((s) => s.focusShowsMe);
  const showPair = useSessionStore((s) => s.showPair);
  const [pairStep, setPairStep] = useState(0);
  const themePref = useThemeStore((s) => s.pref);
  const [osNotifGranted, setOsNotifGranted] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<"reset" | "wipe" | null>(null);

  useFocusEffect(
    useCallback(() => {
      void Notifications.getPermissionsAsync()
        .then((p) => setOsNotifGranted(p.granted))
        .catch(() => setOsNotifGranted(null));
    }, []),
  );

  const resetIdentity = () => {
    void (async () => {
      const ok = await useUiStore.getState().requestConfirm({
        title: "Reset identity?",
        body: "You'll get a fresh anonymous identity. Your rooms stay, but you'll rejoin as someone new.",
        confirmLabel: "Reset",
        destructive: true,
      });
      if (!ok) return;
      setBusyAction("reset");
      setError(null);
      try {
        await useSessionStore.getState().resetIdentity();
        useUiStore.getState().pushAlerts([{ id: "identity-reset", severity: "info", title: "New identity issued" }]);
      } catch {
        setError("Couldn't reset identity — check your connection.");
      } finally {
        setBusyAction(null);
      }
    })();
  };

  const wipeData = () => {
    void (async () => {
      const ok = await useUiStore.getState().requestConfirm({
        title: "Delete everything?",
        body: "Leaves all your rooms and deletes your Buds data from this phone and our servers. This can't be undone.",
        confirmLabel: "Delete everything",
        destructive: true,
      });
      if (!ok) return;
      setBusyAction("wipe");
      setError(null);
      try {
        // Server first: if it fails, nothing local is wiped and the user can retry.
        const res = await roomsRpc.deleteMyData();
        if (!res.ok) throw new Error(res.error);
        // Rooms were already left server-side; the local wipe just clears this phone.
        await wipePhone();
        useBudsStore.getState().reset();
        router.replace("/");
      } catch {
        setError("Couldn't delete your data — check your connection and try again.");
        setBusyAction(null);
      }
    })();
  };

  const version = Constants.expoConfig?.version ?? "dev";

  const sendFeedback = () => {
    void Share.share({ message: `Buds feedback (v${version}):\n` });
  };

  // One destructive action at a time: rows go inert while either runs.
  const busy = busyAction != null;
  const osBlocked = osNotifGranted === false;

  return (
    <Screen>
      <NavHeader title="Settings" />
      <ScrollView showsVerticalScrollIndicator={false}>
        <SectionHeader title="Appearance" style={styles.firstSection} />
        <Segmented<ThemePref>
          options={THEME_OPTIONS}
          value={themePref}
          onChange={(p) => useThemeStore.getState().setPref(p)}
          testID="profile-theme"
        />
        {supportsAlternateIcons && (
          <>
            <Text style={[ts.meta, styles.subLabel]}>App icon</Text>
            <AppIconPicker />
          </>
        )}

        <GroupedCard style={styles.pairCard}>
          <ListRow
            leading={
              showPair ? <Pair pose={PAIR_TOUR[pairStep]} size={34} onPress={() => setPairStep((n) => (n + 1) % PAIR_TOUR.length)} /> : undefined
            }
            title="The Pair"
            sub={showPair ? "Tap them to see their moods" : "Two little buds while you wait"}
            trailing={
              <Switch
                value={showPair}
                testID="settings-pair"
                accessibilityLabel="Show the Pair"
                onValueChange={(v) => useSessionStore.getState().setShowPair(v)}
                trackColor={{ true: colors.success, false: colors.raised }}
                thumbColor={colors.onStatus}
              />
            }
          />
        </GroupedCard>

        <SectionHeader title="Map" />
        <GroupedCard>
          <ListRow
            icon={icons.globe}
            title="Distance units"
            value={units === "km" ? "km" : "mi"}
            divider
            a11yLabel={`Distance units, ${units === "km" ? "kilometers" : "miles"}. Tap to switch.`}
            testID={units === "km" ? "profile-units-km" : "profile-units-mi"}
            onPress={() => useSessionStore.getState().setUnits(units === "km" ? "mi" : "km")}
          />
          <ListRow
            icon={icons.trips}
            title="Your route in Focus"
            sub={focusShowsMe ? "Drawn faintly while you focus on others" : "Hidden while you focus on others"}
            value={focusShowsMe ? "On" : "Off"}
            a11yLabel={`Your route in Focus, ${focusShowsMe ? "on" : "off"}. Tap to switch.`}
            testID="profile-focus-me"
            onPress={() => useSessionStore.getState().setFocusShowsMe(!focusShowsMe)}
          />
        </GroupedCard>

        <SectionHeader title="Notifications" />
        <Text style={[ts.meta, styles.caption]}>
          Background alerts per category. In-app toasts always show.
        </Text>
        <GroupedCard>
          {ALL_NOTIFY_CATEGORIES.map((c) => (
            <ListRow
              key={c}
              icon={NOTIFY_ICONS[c]}
              title={NOTIFY_CATEGORY_LABELS[c]}
              divider
              trailing={
                <Switch
                  value={notifyPrefs[c]}
                  testID={`app-settings-notify-${c}`}
                  accessibilityLabel={NOTIFY_CATEGORY_LABELS[c]}
                  onValueChange={(v) => useSessionStore.getState().setNotifyPref(c, v)}
                  trackColor={{ true: colors.success, false: colors.raised }}
                  thumbColor={colors.onStatus}
                />
              }
            />
          ))}
          <ListRow
            icon={icons.bell}
            title="System notifications"
            sub={osNotifGranted == null ? "Unknown" : osNotifGranted ? "On" : "Off — tap to open Settings"}
            chevron={osBlocked}
            a11yHint={osBlocked ? "Opens system settings" : undefined}
            onPress={osBlocked ? () => void Linking.openSettings() : undefined}
          />
        </GroupedCard>

        <SectionHeader title="Identity & data" />
        <GroupedCard>
          <ListRow
            icon={icons.reset}
            title="Reset identity"
            sub={busyAction === "reset" ? "Resetting…" : "Rejoin rooms as someone new"}
            divider
            testID="profile-reset-identity"
            onPress={busy ? undefined : resetIdentity}
          />
          <ListRow
            icon={icons.trash}
            title="Delete my data"
            sub={busyAction === "wipe" ? "Deleting…" : "Leave all rooms and wipe this device"}
            destructive
            testID="profile-wipe"
            onPress={busy ? undefined : wipeData}
          />
        </GroupedCard>
        <ErrorText>{error}</ErrorText>

        <SectionHeader title="Help" />
        <GroupedCard style={styles.faq}>
          <Text style={ts.rowTitle}>How does it work?</Text>
          <Text style={ts.rowSub}>
            Create a room, share the code, and see each other move on one live map. Leave anytime.
          </Text>
          <Text style={[ts.rowTitle, styles.question]}>Who sees my location?</Text>
          <Text style={ts.rowSub}>Only members of rooms you join, only while you share.</Text>
          <Text style={[ts.rowTitle, styles.question]}>Does it drain battery?</Text>
          <Text style={ts.rowSub}>
            Foreground sharing sips; screen-off sharing uses more. You can turn it off per trip.
          </Text>
          <Text style={[ts.rowTitle, styles.question]}>Do I need an account?</Text>
          <Text style={ts.rowSub}>No. Your identity is anonymous to this device.</Text>
        </GroupedCard>

        <SectionHeader title="Support" />
        <GroupedCard>
          <ListRow icon={icons.feedback} title="Send feedback" chevron divider onPress={sendFeedback} />
          <ListRow
            icon={icons.share}
            title="Tell a friend about Buds"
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
            icon={icons.link}
            title="Source code"
            sub="github.com/chrisdco/buds"
            chevron
            onPress={() => void Linking.openURL("https://github.com/chrisdco/buds").catch(() => {})}
          />
        </GroupedCard>
        <Text style={[ts.meta, styles.version]}>Buds {version}</Text>
      </ScrollView>
    </Screen>
  );
}

// Every row in a card carries an icon, so titles share one left edge.
const NOTIFY_ICONS = {
  arrivals: icons.flag,
  separation: icons.warning,
  detours: icons.navigate,
  reconnections: icons.reset,
} as const;

/** Tap the Pair in Settings to see what they do. */
const PAIR_TOUR: PairPose[] = ["waiting", "together", "arrived", "over"];

const THEME_OPTIONS = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
] as const;

const useStyles = makeStyles(() => ({
  firstSection: { marginTop: space.sm },
  pairCard: { marginTop: space.md },
  subLabel: { marginTop: space.md, marginBottom: space.sm },
  caption: { marginBottom: space.sm },
  question: { marginTop: space.md, marginBottom: 2 },
  faq: { padding: space.md },
  version: { textAlign: "center", marginTop: space.lg, marginBottom: space.xl },
}));
