import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { ScrollView, Text, View } from "react-native";

import { GroupedCard, ListRow, NavHeader, SectionHeader, StickyFooter } from "@/components/layout";
import { BudFace } from "@/features/faces/BudFace";
import { icons } from "@/components/Symbol";
import { Button, ErrorText, Screen } from "@/components/ui";
import { colorForUser, space } from "@/constants/theme";

import { TripIcon } from "@/features/trips/TripIcon";
import { getActiveRoom, type ActiveRoomRef } from "@/lib/activeRoom";
import { shortDate, tripsWith } from "@/lib/tripHistory";
import { MODE_OPTIONS } from "@/modes/modeOptions";
import { inviteErrorText, isBud, useBudsStore } from "@/stores/budsStore";
import { useRecentsStore } from "@/stores/recentsStore";
import { useUiStore } from "@/stores/uiStore";
import { makeStyles, useTypeScale } from "@/theme";

// One bud: the trips you shared, newest first, and a way to start the next
// one. "Add as bud" saves them on the server (no contacts, no accounts:
// you've shared a room), and then you can invite them straight into the
// room you're in; the invite shows on their Home.
const SHOWN = 5;

export default function BudScreen() {
  const styles = useStyles();
  const ts = useTypeScale();
  const router = useRouter();
  const { id: rawId } = useLocalSearchParams<{ id: string }>();
  const id = Array.isArray(rawId) ? (rawId[0] ?? "") : (rawId ?? "");
  const recents = useRecentsStore((s) => s.recents);
  const [nowMs] = useState(() => Date.now());
  const trips = tripsWith(recents ?? [], id);
  // Newest room carries their latest display name.
  const name = trips[0]?.buds?.find((b) => b.userId === id)?.name;
  const buds = useBudsStore((s) => s.buds);
  const added = isBud(buds, id);
  const [activeRoom, setActiveRoom] = useState<ActiveRoomRef | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [invitedTo, setInvitedTo] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      void getActiveRoom().then(setActiveRoom);
      void useBudsStore.getState().refreshBuds();
    }, []),
  );

  const add = async () => {
    setBusy(true);
    setError(null);
    const err = await useBudsStore.getState().add(id);
    setBusy(false);
    if (err) setError(err === "no_shared_room" ? "You can add people you've been on a trip with." : "Couldn't add them. Check your connection.");
  };
  const invite = async () => {
    if (!activeRoom) return;
    setBusy(true);
    setError(null);
    const err = await useBudsStore.getState().invite(activeRoom.id, id);
    setBusy(false);
    if (err) setError(inviteErrorText(err));
    else setInvitedTo(activeRoom.id);
  };
  const remove = () => {
    void (async () => {
      const ok = await useUiStore.getState().requestConfirm({
        title: `Remove ${name ?? "this bud"}?`,
        body: "You can add them again after another trip together.",
        confirmLabel: "Remove",
        destructive: true,
      });
      if (ok) void useBudsStore.getState().remove(id);
    })();
  };

  if (!name) {
    return (
      <Screen>
        <NavHeader />
        <View style={styles.center}>
          <Text style={ts.section}>No trips together</Text>
          <Text style={[ts.rowSub, styles.centerSub]}>Trips you share show up here.</Text>
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      <NavHeader testID="bud-detail" />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        <View style={styles.hero}>
          <View style={[styles.ring, { borderColor: colorForUser(id) }]}>
            <BudFace userId={id} name={name} size={88} />
          </View>
          <Text style={ts.display} accessibilityRole="header" numberOfLines={1}>
            {name}
          </Text>
          <Text style={ts.rowSub}>
            {[added ? "Bud" : null, `${trips.length} ${trips.length === 1 ? "trip" : "trips"} together`]
              .filter(Boolean)
              .join(" · ")}
          </Text>
        </View>

        <SectionHeader title="Trips together" />
        <GroupedCard>
          {trips.slice(0, SHOWN).map((r, i) => {
            const mode = MODE_OPTIONS.find((m) => m.id === r.mode);
            const where = r.destLabel ? `to ${r.destLabel}` : (mode?.label ?? null);
            return (
              <ListRow
                key={r.id}
                leading={<TripIcon emoji={r.emoji} mode={r.mode} />}
                title={r.name}
                sub={[shortDate(r.lastAtMs, nowMs), where].filter(Boolean).join(" · ") || null}
                chevron
                divider={i < Math.min(trips.length, SHOWN) - 1 || trips.length > SHOWN}
                testID={`bud-trip-${r.code}`}
                onPress={() => router.push(`/trip/${r.id}`)}
              />
            );
          })}
          {trips.length > SHOWN && (
            <ListRow
              icon={icons.history}
              title={`See all ${trips.length} trips`}
              chevron
              testID="bud-see-all"
              onPress={() => router.push({ pathname: "/all-trips", params: { bud: id } })}
            />
          )}
        </GroupedCard>

        {added ? (
          <GroupedCard style={styles.removeCard}>
            <ListRow icon={icons.trash} title="Remove bud" destructive testID="bud-remove" onPress={remove} />
          </GroupedCard>
        ) : null}
        <ErrorText>{error}</ErrorText>
      </ScrollView>

      <StickyFooter
        summary={
          !added
            ? `Add ${name} to invite them from any trip`
            : activeRoom
              ? invitedTo === activeRoom.id
                ? `It's on ${name}'s Home screen in Buds`
                : null
              : `Start a trip, then invite ${name} from here`
        }
      >
        {!added ? (
          <Button label="Add as bud" busy={busy} testID="bud-add" onPress={() => void add()} />
        ) : activeRoom ? (
          <Button
            label={invitedTo === activeRoom.id ? "Invited" : `Invite to ${activeRoom.name}`}
            busy={busy}
            disabled={invitedTo === activeRoom.id}
            testID="bud-invite"
            onPress={() => void invite()}
          />
        ) : null}
        <Button
          label="New trip"
          variant={added && !activeRoom ? "primary" : "ghost"}
          testID="bud-new-room"
          onPress={() => router.push("/create")}
        />
      </StickyFooter>
    </Screen>
  );
}

const useStyles = makeStyles(() => ({
  scroll: { paddingBottom: space.xl },
  hero: { alignItems: "center", gap: space.sm, marginTop: space.md, marginBottom: space.md },
  ring: { borderWidth: 3, borderRadius: 50, padding: 3, marginBottom: space.xs },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: space.sm },
  centerSub: { textAlign: "center" },
  removeCard: { marginTop: space.lg },
}));
