import { useRouter } from "expo-router";
import { useState } from "react";
import { ScrollView, Text, View } from "react-native";

import { GroupedCard, GroupLabel, ListRow, NavHeader } from "@/components/layout";
import { AppSymbol, icons } from "@/components/Symbol";
import { ErrorText, Screen } from "@/components/ui";
import { space } from "@/constants/theme";

import { wipePhone } from "@/lib/wipePhone";
import { roomsRpc } from "@/services/rpc/rooms";
import { useBudsStore } from "@/stores/budsStore";
import { useSessionStore } from "@/stores/sessionStore";
import { useUiStore } from "@/stores/uiStore";
import { makeStyles, useColors, useTypeScale } from "@/theme";

// What Buds knows and who sees it, in plain words, then the two ways to
// start over. Both ask first.
export default function PrivacyScreen() {
  const styles = useStyles();
  const colors = useColors();
  const ts = useTypeScale();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<"reset" | "wipe" | null>(null);
  // One at a time: both rows go inert while either runs.
  const busy = busyAction != null;

  const resetIdentity = () => {
    void (async () => {
      const ok = await useUiStore.getState().requestConfirm({
        title: "Reset identity?",
        body: "You'll get a fresh anonymous identity. Your trips stay, but you'll rejoin as someone new.",
        confirmLabel: "Reset",
        destructive: true,
      });
      if (!ok) return;
      setBusyAction("reset");
      setError(null);
      try {
        await useSessionStore.getState().resetIdentity();
        // Buds and invites belong to the old identity.
        useBudsStore.getState().reset();
        useUiStore.getState().pushAlerts([{ id: "identity-reset", severity: "info", title: "New identity issued" }]);
      } catch {
        setError("Couldn't reset your identity. Check your connection.");
      } finally {
        setBusyAction(null);
      }
    })();
  };

  const wipeData = () => {
    void (async () => {
      const ok = await useUiStore.getState().requestConfirm({
        title: "Delete everything?",
        body: "Leaves all your trips and deletes your Buds data from this phone and our servers. This can't be undone.",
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
        setError("Couldn't delete your data. Check your connection and try again.");
        setBusyAction(null);
      }
    })();
  };

  return (
    <Screen>
      <NavHeader title="Privacy and data" />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        <View style={styles.facts}>
          {FACTS.map((f) => (
            <View key={f.title} style={styles.fact}>
              <AppSymbol name={f.icon} fallback={f.icon.fallback} size={24} tintColor={colors.text} />
              <View style={styles.factText}>
                <Text style={ts.rowTitle}>{f.title}</Text>
                <Text style={ts.rowSub}>{f.body}</Text>
              </View>
            </View>
          ))}
        </View>

        <GroupLabel title="Start over" />
        <GroupedCard>
          <ListRow
            plainIcon
            icon={icons.reset}
            title="Reset identity"
            sub={busyAction === "reset" ? "Resetting…" : "Rejoin trips as someone new"}
            divider
            testID="profile-reset-identity"
            onPress={busy ? undefined : resetIdentity}
          />
          <ListRow
            plainIcon
            icon={icons.trash}
            title="Delete my data"
            sub={busyAction === "wipe" ? "Deleting…" : "From this phone and our servers"}
            destructive
            testID="profile-wipe"
            onPress={busy ? undefined : wipeData}
          />
        </GroupedCard>
        <ErrorText>{error}</ErrorText>
      </ScrollView>
    </Screen>
  );
}

const FACTS = [
  { icon: icons.group, title: "Only your group sees you", body: "And only while you share. Leave, and it stops." },
  { icon: icons.profile, title: "No account", body: "No email or phone number. This phone just gets an anonymous ID." },
  { icon: icons.trips, title: "Your trip routes stay here", body: "The path you drove is kept on this phone only." },
] as const;

const useStyles = makeStyles(() => ({
  scroll: { paddingTop: space.sm, paddingBottom: space.xl },
  facts: { gap: space.lg, paddingHorizontal: space.xs, paddingVertical: space.sm },
  fact: { flexDirection: "row", gap: space.md },
  factText: { flex: 1, gap: 2 },
}));
