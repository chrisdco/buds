import { useLocalSearchParams } from "expo-router";
import { useDeferredValue, useMemo, useState } from "react";
import { SectionList, Text, View } from "react-native";

import { NavHeader, SectionHeader } from "@/components/layout";
import { Pair } from "@/components/Pair";
import { Screen, TextField } from "@/components/ui";
import { radius, space } from "@/constants/theme";
import { TripRow } from "@/features/trips/TripRow";
import { groupByMonth, searchTrips, tripsWith } from "@/lib/tripHistory";
import { useRecentsStore } from "@/stores/recentsStore";
import { makeStyles, useTypeScale } from "@/theme";

/** Below this a search box is more to look at than to look through. */
const SEARCH_FROM = 8;

// Every trip this phone remembers, by month, with search. The Trips tab
// shows only the latest few and opens this. ?bud=<userId>: only the trips
// shared with that person (from their page).
export default function AllTripsScreen() {
  const styles = useStyles();
  const ts = useTypeScale();
  const { bud } = useLocalSearchParams<{ bud?: string }>();
  const recents = useRecentsStore((s) => s.recents);
  const [query, setQuery] = useState("");
  const typed = useDeferredValue(query);
  const [nowMs] = useState(() => Date.now());

  const trips = useMemo(() => (bud ? tripsWith(recents ?? [], bud) : (recents ?? [])), [recents, bud]);
  const sections = useMemo(
    () => groupByMonth(searchTrips(trips, typed), nowMs).map((s) => ({ ...s, data: s.rooms })),
    [trips, typed, nowMs],
  );
  const name = bud ? trips[0]?.buds?.find((b) => b.userId === bud)?.name : undefined;

  return (
    <Screen>
      <NavHeader title={bud ? `Trips with ${name ?? "this bud"}` : "All trips"} testID="all-trips" />
      {(trips.length >= SEARCH_FROM || query.length > 0) && (
        <TextField
          value={query}
          onChangeText={setQuery}
          placeholder="Place, trip or bud"
          autoCorrect={false}
          returnKeyType="search"
          accessibilityLabel="Search your trips"
          testID="all-trips-search"
        />
      )}
      <SectionList
        sections={sections}
        keyExtractor={(r) => r.id}
        stickySectionHeadersEnabled={false}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={styles.list}
        renderSectionHeader={({ section }) => <SectionHeader title={`${section.title} · ${section.rooms.length}`} />}
        // One card per month, drawn row by row so only what's on screen mounts.
        renderItem={({ item, index, section }) => (
          <View>
            {index < section.rooms.length - 1 && <View style={styles.seam} />}
            <View
              style={[styles.card, index === 0 && styles.first, index === section.rooms.length - 1 && styles.last]}
            >
              <TripRow trip={item} nowMs={nowMs} divider={index < section.rooms.length - 1} />
            </View>
          </View>
        )}
        ListEmptyComponent={
          recents === null ? undefined : (
            <View style={styles.empty} testID="all-trips-empty">
              <Pair pose={typed.trim() ? "searching" : "waiting"} size={40} />
              <Text style={ts.rowTitle}>{typed.trim() ? "No trips match" : "No trips yet"}</Text>
              <Text style={[ts.rowSub, styles.emptySub]}>
                {typed.trim() ? "Try a place, a trip name or a bud." : "Rooms you create or join show up here."}
              </Text>
            </View>
          )
        }
      />
    </Screen>
  );
}

const useStyles = makeStyles((colors) => ({
  list: { paddingBottom: space.xl },
  card: { backgroundColor: colors.surface, paddingHorizontal: space.md, overflow: "hidden" },
  // Rows land on part pixels: fill the gap so the page never shows between.
  seam: { position: "absolute", left: 0, right: 0, bottom: -1, height: 1, backgroundColor: colors.surface },
  first: { borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  last: { borderBottomLeftRadius: radius.lg, borderBottomRightRadius: radius.lg },
  empty: { alignItems: "center", gap: space.sm, paddingVertical: space.xl },
  emptySub: { textAlign: "center" },
}));
