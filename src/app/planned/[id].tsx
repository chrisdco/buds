import * as Linking from "expo-linking";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { AppState, ScrollView, Text, View } from "react-native";

import { GroupedCard, IconTile, ListRow, NavHeader, StickyFooter } from "@/components/layout";
import { AppSymbol, icons } from "@/components/Symbol";
import { Button, Screen } from "@/components/ui";
import { space } from "@/constants/theme";

import { createHref } from "@/features/create/flows";
import { countdownLabel, LEAD_CHOICES, whenLabel } from "@/lib/planned";
import { WhenSheet } from "@/features/planned/WhenSheet";
import { placeCreateParams } from "@/lib/tripPresets";
import { remindersMayBeLate } from "@/services/notifications";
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
  const [picking, setPicking] = useState(false);
  const [mayBeLate, setMayBeLate] = useState(false);
  const reminderOn = !!trip?.notifId;

  useEffect(() => {
    let alive = true;
    const check = () => void remindersMayBeLate().then((late) => alive && setMayBeLate(late));
    check();
    // Also after a visit to the phone's settings.
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") check();
    });
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);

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
  const countdown = countdownLabel(trip.atMs, nowMs);

  const move = (atMs: number, leadMin: number) => {
    setPicking(false);
    if (busy) return;
    setBusy(true);
    void usePlannedStore
      .getState()
      .reschedule(trip.id, atMs, leadMin)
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
            {/* Days away, the countdown is already the date. */}
            {countdown === when ? when : `${countdown} · ${when}`}
          </Text>
        </View>

        <GroupedCard>
          {trip.place.address ? <ListRow icon={icons.pin} title={trip.place.address} sub="Address" divider /> : null}
          <ListRow
            icon={icons.clock}
            title="Change time"
            chevron
            divider
            testID="planned-when"
            onPress={() => setPicking(true)}
          />
          <ListRow
            icon={icons.bell}
            title="Reminder"
            value={trip.notifId ? "On" : "Off"}
            sub={
              trip.notifId
                ? trip.leadMin
                  ? `${LEAD_CHOICES.find((c) => c.min === trip.leadMin)?.label ?? `${trip.leadMin} min`} before`
                  : "When it's time to go"
                : "Tap to get a nudge"
            }
            testID="planned-reminder"
            divider={reminderOn && mayBeLate}
            onPress={trip.notifId ? undefined : turnOnReminder}
          />
          {reminderOn && mayBeLate ? (
            <ListRow
              icon={icons.clock}
              title="Remind me on time"
              sub="Your phone may hold it back by up to an hour"
              chevron
              testID="planned-on-time"
              onPress={() => void usePlannedStore.getState().remindOnTime()}
            />
          ) : null}
        </GroupedCard>

        <GroupedCard style={styles.cancelCard}>
          <ListRow icon={icons.trash} title="Cancel plan" destructive testID="planned-cancel" onPress={cancel} />
        </GroupedCard>
      </ScrollView>

      <StickyFooter>
        <Button label="Start now" testID="planned-start" onPress={startNow} />
      </StickyFooter>
      <WhenSheet
        open={picking}
        title="When are you going?"
        testID="planned-when"
        atMs={trip.atMs}
        leadMin={trip.leadMin ?? 0}
        onClose={() => setPicking(false)}
        onSet={move}
      />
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
