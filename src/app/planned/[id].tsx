import * as Linking from "expo-linking";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { ScrollView, Text, View } from "react-native";

import { GroupedCard, IconTile, ListRow, NavHeader, SectionHeader, StickyFooter } from "@/components/layout";
import { AppSymbol, icons } from "@/components/Symbol";
import { Button, Screen } from "@/components/ui";
import { space } from "@/constants/theme";

import { createHref } from "@/features/create/flows";
import { countdownLabel, whenLabel } from "@/lib/planned";
import { WhenPicker } from "@/features/planned/WhenPicker";
import { placeCreateParams } from "@/lib/tripPresets";
import { usePlannedStore } from "@/stores/plannedStore";
import { showNotice, useUiStore } from "@/stores/uiStore";
import { makeStyles, useColors, useTypeScale } from "@/theme";

// One planned trip ("Later"): where, when, whether a reminder is set. Move
// it to another slot, start it now, or drop it. Rows on Home and Trips land
// here instead of creating a room on tap.
export default function PlannedTripScreen() {
  const styles = useStyles();
  const colors = useColors();
  const ts = useTypeScale();
  const router = useRouter();
  const { id: rawId } = useLocalSearchParams<{ id: string }>();
  const id = Array.isArray(rawId) ? (rawId[0] ?? "") : (rawId ?? "");
  const trip = usePlannedStore((s) => s.planned?.find((t) => t.id === id));
  const [nowMs] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);

  if (!trip) {
    return (
      <Screen>
        <NavHeader />
        <View style={styles.center}>
          <Text style={ts.section}>Plan not found</Text>
          <Text style={[ts.rowSub, styles.centerSub]}>It may have passed or been cancelled.</Text>
        </View>
      </Screen>
    );
  }

  const when = whenLabel(trip.atMs, nowMs);

  const move = (atMs: number) => {
    if (busy) return;
    setBusy(true);
    void usePlannedStore
      .getState()
      .reschedule(trip.id, atMs)
      .finally(() => setBusy(false));
  };

  const cancel = () => {
    void (async () => {
      const ok = await useUiStore.getState().requestConfirm({
        title: `Cancel trip to ${trip.place.name}?`,
        body: trip.notifId ? "Its reminder is cancelled too." : undefined,
        confirmLabel: "Cancel trip",
        cancelLabel: "Keep",
        destructive: true,
      });
      if (!ok) return;
      void usePlannedStore.getState().cancel(trip.id);
      router.back();
    })();
  };

  const turnOnReminder = () => {
    if (busy) return;
    setBusy(true);
    void (async () => {
      try {
        const result = await usePlannedStore.getState().remind(trip.id);
        if (result === "failed") await showNotice("Couldn't set the reminder", "Pick a new time and try again.");
        if (result !== "blocked") return;
        const open = await useUiStore.getState().requestConfirm({
          title: "Your phone is blocking notifications",
          body: "Allow them for Buds, then turn the reminder on here.",
          confirmLabel: "Open phone settings",
          cancelLabel: "Not now",
          destructive: false,
        });
        if (open) void Linking.openSettings();
      } finally {
        setBusy(false);
      }
    })();
  };

  const startNow = () => {
    // The room replaces the plan, but only once it exists (useCreateForm
    // drops it then): backing out of create must not lose the plan.
    router.replace(createHref({ ...placeCreateParams(trip.place), plan: trip.id }));
  };

  return (
    <Screen>
      <NavHeader testID="planned-detail" />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        <View style={styles.hero}>
          <IconTile>
            <AppSymbol name={icons.calendar} fallback={icons.calendar.fallback} size={22} tintColor={colors.text} />
          </IconTile>
          <Text style={[ts.display, styles.title]} accessibilityRole="header" numberOfLines={2}>
            {trip.place.name}
          </Text>
          <Text style={ts.rowSub}>
            {countdownLabel(trip.atMs, nowMs)} · {when}
          </Text>
        </View>

        <GroupedCard>
          {trip.place.address ? <ListRow icon={icons.pin} title={trip.place.address} sub="Address" divider /> : null}
          <ListRow
            icon={icons.bell}
            title="Reminder"
            value={trip.notifId ? "On" : "Off"}
            sub={trip.notifId ? null : "Tap to get a nudge when it's time"}
            testID="planned-reminder"
            onPress={trip.notifId ? undefined : turnOnReminder}
          />
        </GroupedCard>

        <SectionHeader title="Change time" />
        <WhenPicker atMs={trip.atMs} testID="planned-when" onChange={move} />

        <GroupedCard style={styles.cancelCard}>
          <ListRow icon={icons.trash} title="Cancel plan" destructive testID="planned-cancel" onPress={cancel} />
        </GroupedCard>
      </ScrollView>

      <StickyFooter>
        <Button label="Start now" testID="planned-start" onPress={startNow} />
      </StickyFooter>
    </Screen>
  );
}

const useStyles = makeStyles(() => ({
  scroll: { paddingBottom: space.xl },
  hero: { gap: space.sm, marginTop: space.md, marginBottom: space.lg },
  title: { marginTop: space.xs },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: space.sm },
  centerSub: { textAlign: "center" },
  cancelCard: { marginTop: space.lg },
}));
