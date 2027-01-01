import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ScrollView, Share, Text, View } from "react-native";

import { GroupedCard, ListRow, NavHeader, SectionHeader, StickyFooter } from "@/components/layout";
import { Pair } from "@/components/Pair";
import { BudFace } from "@/features/faces/BudFace";
import { icons } from "@/components/Symbol";
import { Button, ErrorText, Screen } from "@/components/ui";
import { colorForUser, space } from "@/constants/theme";

import { createHref } from "@/features/create/flows";
import { TripPhotos } from "@/features/photos/TripPhotos";
import { RecapMap } from "@/features/trips/RecapMap";
import { StatTiles } from "@/features/trips/StatTiles";
import { TripIcon } from "@/features/trips/TripIcon";
import { useRejoin } from "@/features/trips/useRejoin";
import { formatDistanceM } from "@/lib/geo";
import { formatDurationS } from "@/lib/time";
import { homeMessage, YOU_ARE_HOME } from "@/lib/roomExit";
import { goAgainParams, shortDate } from "@/lib/tripHistory";
import { arrivalLabel, arrivalOrder, recapStats } from "@/lib/tripRecap";
import { getTrack, type TripTrack } from "@/lib/tripTrack";
import { MODE_OPTIONS } from "@/modes/modeOptions";
import { useRecentsStore } from "@/stores/recentsStore";
import { useSessionStore } from "@/stores/sessionStore";
import { makeStyles, useColors, useTypeScale } from "@/theme";

// One past trip (Uber Activity's trip detail): what it was, where it went,
// who came. Rejoin if the room is still alive, or start a fresh room with
// the same mode and place. All local history: "Remove" never touches the
// server room. On top, the recap (docs/product-plan.md, stage 2): your path,
// time taken, how far, who arrived when, and a share. A trip that just
// ended lands here (?endTitle=&endBody= say how it ended).
export default function TripDetailScreen() {
  const styles = useStyles();
  const colors = useColors();
  const ts = useTypeScale();
  const router = useRouter();
  const { id: rawId, endTitle, endBody } = useLocalSearchParams<{ id: string; endTitle?: string; endBody?: string }>();
  const id = Array.isArray(rawId) ? (rawId[0] ?? "") : (rawId ?? "");
  const trip = useRecentsStore((s) => s.recents?.find((r) => r.id === id));
  const myUserId = useSessionStore((s) => s.userId);
  const units = useSessionStore((s) => s.units);
  const [nowMs] = useState(() => Date.now());
  const [track, setTrack] = useState<TripTrack | null>(null);
  const { rejoin, error, busyId } = useRejoin();

  useEffect(() => {
    let live = true;
    void getTrack(id).then((t) => {
      if (live) setTrack(t);
    });
    return () => {
      live = false;
    };
  }, [id]);

  if (!trip) {
    return (
      <Screen>
        <NavHeader />
        <View style={styles.center}>
          <Text style={ts.section}>{error ? "Can't rejoin" : "Trip not found"}</Text>
          {/* A terminal rejoin error prunes the trip, which lands here: say
          why instead of silently popping. */}
          <Text style={[ts.rowSub, styles.centerSub]}>{error ?? "It may have been removed from your history."}</Text>
        </View>
      </Screen>
    );
  }

  const mode = MODE_OPTIONS.find((m) => m.id === trip.mode);
  const when = shortDate(trip.lastAtMs, nowMs);
  const buds = arrivalOrder(trip.buds ?? [], trip.arrivals);
  const stats = recapStats(trip, track);
  const dest = trip.destLat != null && trip.destLng != null ? { lat: trip.destLat, lng: trip.destLng } : null;
  type Tile = { key: string; value: string | number; label: string };
  const tiles = ([
    stats.durationMs != null ? { key: "time", value: formatDurationS(stats.durationMs / 1000), label: "Time" } : null,
    stats.distanceM != null ? { key: "distance", value: formatDistanceM(stats.distanceM, units), label: "You went" } : null,
    stats.people > 1 ? { key: "people", value: stats.people, label: "People" } : null,
  ] as (Tile | null)[]).filter((t): t is Tile => t != null);
  const myArrival = myUserId ? arrivalLabel(trip.arrivals?.[myUserId], trip.startedAtMs) : null;

  const remove = () => {
    void useRecentsStore.getState().remove(trip.id);
    router.back();
  };

  return (
    <Screen>
      <NavHeader testID="trip-detail" />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        {endTitle ? (
          <View style={styles.ended} testID="trip-ended">
            {trip.endedAtMs != null && <Pair pose="over" size={34} />}
            <View style={styles.endedText}>
              <Text style={ts.section}>{endTitle}</Text>
              {endBody ? <Text style={ts.rowSub}>{endBody}</Text> : null}
            </View>
          </View>
        ) : null}
        <View style={styles.hero}>
          <TripIcon emoji={trip.emoji} mode={trip.mode} />
          <Text style={[ts.display, styles.title]} accessibilityRole="header" numberOfLines={2}>
            {trip.name}
          </Text>
          <Text style={ts.rowSub}>{[mode?.label, when, myArrival].filter(Boolean).join(" · ")}</Text>
        </View>

        {track && track.pts.length >= 2 ? (
          <RecapMap track={track} dest={dest} color={myUserId ? colorForUser(myUserId) : colors.accent} replayAs={myUserId} />
        ) : null}
        {tiles.length > 0 ? (
          <View style={styles.tiles}>
            <StatTiles stats={tiles} />
          </View>
        ) : null}
        <View style={styles.share}>
          {endTitle === YOU_ARE_HOME && trip.endedAtMs != null ? (
            <Button
              label="Tell someone you're home"
              testID="trip-tell-home"
              onPress={() =>
                void Share.share({ message: homeMessage(trip.arrivals?.[myUserId ?? ""] ?? trip.endedAtMs ?? nowMs) }).catch(() => {})
              }
            />
          ) : null}
          <Button label="Share recap" variant="ghost" testID="trip-share-recap" onPress={() => router.push({ pathname: "/card/[id]", params: { id } })} />
        </View>
        <TripPhotos roomId={id} endedAtMs={trip.endedAtMs} />

        <GroupedCard style={styles.facts}>
          {trip.destLabel ? <ListRow icon={icons.pin} title={trip.destLabel} sub="Destination" divider /> : null}
          <ListRow icon={icons.code} title="Trip code" value={trip.code} divider />
          <ListRow
            icon={icons.profile}
            title="You joined as"
            value={trip.role === "traveler" ? "Traveler" : "Spectator"}
          />
        </GroupedCard>

        <SectionHeader title={buds.length > 0 ? `Who came · ${buds.length}` : "Who came"} />
        {buds.length > 0 ? (
          <GroupedCard>
            {buds.map((b, i) => (
              <ListRow
                key={b.userId}
                leading={<BudFace userId={b.userId} name={b.name} size={36} />}
                title={b.name}
                sub={arrivalLabel(b.arrivedAtMs, trip.startedAtMs) ?? undefined}
                chevron
                testID={`trip-bud-${b.userId}`}
                onPress={() => router.push(`/bud/${b.userId}`)}
                divider={i < buds.length - 1}
              />
            ))}
          </GroupedCard>
        ) : (
          <Text style={ts.rowSub}>Just you on this one.</Text>
        )}

        <GroupedCard style={styles.removeCard}>
          <ListRow icon={icons.trash} title="Remove from history" destructive testID="trip-remove" onPress={remove} />
        </GroupedCard>
        <ErrorText>{error}</ErrorText>
      </ScrollView>

      <StickyFooter>
        <View style={styles.actions}>
          <View style={styles.action}>
            <Button
              label="Go again"
              variant={trip.endedAtMs == null ? "ghost" : "primary"}
              testID="trip-go-again"
              onPress={() => router.push(createHref(goAgainParams(trip)))}
            />
          </View>
          {/* An ended trip can't be rejoined: Go again is the way back. */}
          {trip.endedAtMs == null ? (
            <View style={styles.action}>
              <Button
                label="Rejoin"
                busy={busyId === trip.id}
                testID="trip-rejoin"
                onPress={() => rejoin(trip)}
              />
            </View>
          ) : null}
        </View>
      </StickyFooter>
    </Screen>
  );
}

const useStyles = makeStyles(() => ({
  scroll: { paddingBottom: space.xl },
  hero: { gap: space.sm, marginTop: space.md, marginBottom: space.lg },
  ended: { flexDirection: "row", alignItems: "center", gap: space.md, marginVertical: space.md },
  endedText: { flex: 1, gap: space.xs },
  tiles: { marginTop: space.sm },
  share: { marginTop: space.sm, gap: space.sm },
  title: { marginTop: space.xs },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: space.sm },
  centerSub: { textAlign: "center" },
  removeCard: { marginTop: space.lg },
  facts: { marginTop: space.md },
  actions: { flexDirection: "row", gap: space.sm },
  action: { flex: 1 },
}));
