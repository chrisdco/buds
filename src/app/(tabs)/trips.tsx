import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { Text, View } from "react-native";

import { GroupedCard, ListRow, SectionHeader, TabBarClearance } from "@/components/layout";
import { Button, Screen } from "@/components/ui";
import { WaitingPeepArt } from "@/components/illustrations/WaitingPeepArt";
import { icons } from "@/components/Symbol";
import { space } from "@/constants/theme";

import { countdownLabel } from "@/lib/planned";
import { usePlannedStore } from "@/stores/plannedStore";
import { useRecentsStore } from "@/stores/recentsStore";
import { useUiStore } from "@/stores/uiStore";
import { TabScrollView } from "@/features/nav/TabScrollView";
import { SwipeToDelete } from "@/features/trips/SwipeToDelete";
import { StatTiles } from "@/features/trips/StatTiles";
import { TripRow } from "@/features/trips/TripRow";
import { tripStats } from "@/lib/tripHistory";
import { makeStyles, useTypeScale } from "@/theme";

// Trips tab (Uber Activity): counts at a glance, upcoming planned trips,
// then the latest few rooms this device created or joined. The rest live on
// All trips (search, by month), so this stays a glance however long the
// history gets.
// A row opens the trip's detail (where, who, rejoin or go again). Swipe a
// row left (or long-press it) to remove it.
const RECENT_SHOWN = 4;

export default function TripsScreen() {
  const styles = useStyles();
  const typeScale = useTypeScale();
  const router = useRouter();
  // Resident recents (loaded once at startup): rows paint on first commit,
  // and focus refetches that change nothing don't re-render at all.
  const recents = useRecentsStore((s) => s.recents);

  const planned = usePlannedStore((s) => s.planned);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useFocusEffect(
    useCallback(() => {
      void useRecentsStore.getState().refresh();
      void usePlannedStore.getState().refresh();
      setNowMs(Date.now());
    }, []),
  );

  const cancelPlan = (id: string, name: string) => {
    void (async () => {
      const ok = await useUiStore.getState().requestConfirm({
        title: `Cancel trip to ${name}?`,
        body: "Its reminder is cancelled too.",
        confirmLabel: "Cancel trip",
        cancelLabel: "Keep",
        destructive: true,
      });
      if (ok) await usePlannedStore.getState().cancel(id);
    })();
  };

  const upcoming = planned ?? [];
  const past = recents ?? [];
  const stats = tripStats(past);
  const shown = Math.min(past.length, RECENT_SHOWN);
  const more = past.length > shown;

  return (
    <Screen>
      <TabScrollView showsVerticalScrollIndicator={false}>
        <Text style={[typeScale.display, styles.title]} accessibilityRole="header">
          Trips
        </Text>

        {past.length > 0 && (
          <View style={styles.stats}>
            <StatTiles
              stats={[
                { key: "trips", value: stats.trips, label: stats.trips === 1 ? "Trip" : "Trips" },
                { key: "buds", value: stats.buds, label: stats.buds === 1 ? "Bud" : "Buds" },
                { key: "places", value: stats.places, label: stats.places === 1 ? "Place" : "Places" },
              ]}
            />
          </View>
        )}

        {/* Uber Activity: Upcoming first (scheduled reminders), then Past. */}
        {upcoming.length > 0 && (
          <>
            <SectionHeader title="Upcoming" style={past.length > 0 ? undefined : styles.firstSection} />
            <GroupedCard style={styles.clip}>
              {upcoming.map((t, i) => (
                <SwipeToDelete
                  key={t.id}
                  label="Cancel"
                  testID={`trips-planned-cancel-${t.id}`}
                  onDelete={() => void usePlannedStore.getState().cancel(t.id)}
                >
                  <ListRow
                    icon={icons.calendar}
                    title={t.place.name}
                    sub={`${countdownLabel(t.atMs, nowMs)}${t.notifId ? "" : " · no reminder"}`}
                    chevron
                    divider={i < upcoming.length - 1}
                    a11yLabel={`Planned trip to ${t.place.name}`}
                    a11yHint="Change the time, start now or cancel"
                    testID={`trips-planned-${t.id}`}
                    onPress={() => router.push(`/planned/${t.id}`)}
                    onLongPress={() => cancelPlan(t.id, t.place.name)}
                  />
                </SwipeToDelete>
              ))}
            </GroupedCard>
          </>
        )}

        {/* recents === null only before the startup preload resolves: render
        nothing (same black) rather than flashing the empty state. */}
        {recents === null ? null : past.length === 0 ? (
          <>
            <SectionHeader title="Past" style={upcoming.length === 0 ? styles.firstSection : undefined} />
            <View style={styles.empty} testID="trips-empty">
              <WaitingPeepArt width={120} />
              <Text style={typeScale.rowTitle}>No trips yet</Text>
              <Text style={[typeScale.rowSub, styles.emptySub]}>
                Rooms you create or join show up here so you can jump back in.
              </Text>
              <View style={styles.emptyActions}>
                <View style={styles.emptyBtn}>
                  <Button
                    label="New room"
                    size="compact"
                    testID="trips-empty-create"
                    onPress={() => router.push("/create")}
                  />
                </View>
                <View style={styles.emptyBtn}>
                  <Button
                    label="Join"
                    size="compact"
                    variant="ghost"
                    testID="trips-empty-join"
                    onPress={() => router.push("/join")}
                  />
                </View>
              </View>
            </View>
          </>
        ) : (
          <>
            <SectionHeader title="Recent" />
            <GroupedCard style={styles.clip}>
              {past.slice(0, RECENT_SHOWN).map((r, i) => (
                <TripRow key={r.id} trip={r} nowMs={nowMs} divider={i < shown - 1 || more} />
              ))}
              {more && (
                <ListRow
                  icon={icons.history}
                  title={`See all ${past.length} trips`}
                  chevron
                  testID="trips-see-all"
                  onPress={() => router.push("/all-trips")}
                />
              )}
            </GroupedCard>
          </>
        )}

        <TabBarClearance />
      </TabScrollView>
    </Screen>
  );
}

const useStyles = makeStyles(() => ({
  title: { marginTop: space.lg },
  firstSection: { marginTop: space.lg },
  stats: { marginTop: space.lg },
  // Swipe actions slide in from the card's rim; clip them to its corners.
  clip: { overflow: "hidden" },
  empty: { alignItems: "center", gap: space.sm, paddingVertical: space.md },
  emptySub: { textAlign: "center", paddingHorizontal: space.lg },
  emptyActions: { flexDirection: "row", gap: space.sm, alignSelf: "stretch", marginTop: space.sm },
  emptyBtn: { flex: 1 },
}));
