import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";

import { GroupedCard, ListRow, NavHeader, SectionHeader, StickyFooter } from "@/components/layout";
import { icons } from "@/components/Symbol";
import { Button, ErrorText, Screen } from "@/components/ui";
import { space } from "@/constants/theme";
import { MAX_EVENT_STOPS, canManageEvent, eventState, stopTime } from "@/features/event/itinerary";
import { roomsRpc } from "@/services/rpc/rooms";
import { useMembersStore } from "@/stores/membersStore";
import { useRoomStore } from "@/stores/roomStore";
import { useSessionStore } from "@/stores/sessionStore";
import { useUiStore } from "@/stores/uiStore";
import { makeStyles, useTypeScale } from "@/theme";

// The event's itinerary (E1): done, now, and what's coming. The host and
// co-hosts add stops as the day goes, remove upcoming ones, and move
// everyone on.
export default function ItineraryScreen() {
  const styles = useStyles();
  const ts = useTypeScale();
  const router = useRouter();
  const room = useRoomStore((s) => s.room);
  const members = useMembersStore((s) => s.members);
  const myUserId = useSessionStore((s) => s.userId);
  const [error, setError] = useState<string | null>(null);
  const event = eventState(room);
  const canManage = canManageEvent(room, myUserId, members);

  const guard = async (action: () => Promise<{ ok: boolean; error?: string }>) => {
    setError(null);
    const r = await action();
    if (!r.ok) {
      setError(
        r.error === "too_many_stops"
          ? `An event can have up to ${MAX_EVENT_STOPS} stops.`
          : r.error === "stale"
            ? "Someone already moved the group on."
            : r.error === "network"
              ? "Couldn't reach Buds. Check your connection."
              : "That didn't work. Only the host and co-hosts can change the itinerary.",
      );
    }
  };

  // A place picked in search comes back here as the next stop.
  useFocusEffect(
    useCallback(() => {
      const pick = useUiStore.getState().createPick;
      const r = useRoomStore.getState().room;
      if (!pick || !r) return;
      useUiStore.getState().setCreatePick(null);
      void guard(() => roomsRpc.addEventStop(r.id, pick));
    }, []),
  );

  if (!room || !event) {
    return (
      <Screen>
        <NavHeader title="Itinerary" />
        <Text style={ts.body}>This room has no itinerary.</Text>
      </Screen>
    );
  }

  const next = () => {
    if (!event.next) return;
    void (async () => {
      const ok = await useUiStore.getState().requestConfirm({
        title: `Move on to ${event.next!.label}?`,
        body: "Everyone's route switches to the next stop.",
        confirmLabel: "Next stop",
        destructive: false,
      });
      if (ok) await guard(() => roomsRpc.nextEventStop(room.id, event.idx));
    })();
  };
  const remove = (idx: number, label: string) => {
    void (async () => {
      const ok = await useUiStore.getState().requestConfirm({
        title: `Remove ${label}?`,
        body: "It comes off the itinerary for everyone.",
        confirmLabel: "Remove",
        destructive: true,
      });
      if (ok) await guard(() => roomsRpc.removeEventStop(room.id, idx));
    })();
  };

  return (
    <Screen>
      <NavHeader title="Itinerary" />
      <ScrollView showsVerticalScrollIndicator={false}>
        <SectionHeader title={room.name} />
        <GroupedCard>
          {event.stops.map((s, i) => {
            const state = i < event.idx ? "Done" : i === event.idx ? "Now" : null;
            const sub = [state, s.atMs != null ? stopTime(s.atMs) : null].filter(Boolean).join(" · ") || null;
            return (
              <ListRow
                key={`${i}-${s.label}`}
                icon={i === event.idx ? icons.pin : undefined}
                title={`${i + 1}. ${s.label}`}
                sub={sub}
                divider={i < event.stops.length - 1}
                testID={`itinerary-stop-${i}`}
                // Host and co-hosts set a time on the current or an upcoming stop.
                onPress={
                  canManage && i >= event.idx
                    ? () => router.push({ pathname: "/room/[id]/stop-time", params: { id: room.id, idx: String(i) } })
                    : undefined
                }
                chevron={canManage && i >= event.idx}
                trailing={
                  canManage && i > event.idx ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Remove ${s.label}`}
                      testID={`itinerary-remove-${i}`}
                      hitSlop={12}
                      onPress={() => remove(i, s.label)}
                    >
                      <Text style={styles.remove}>Remove</Text>
                    </Pressable>
                  ) : undefined
                }
              />
            );
          })}
        </GroupedCard>
        <ErrorText>{error}</ErrorText>
        {canManage && (
          <View style={styles.actions}>
            {event.stops.length < MAX_EVENT_STOPS && (
              <Button
                label="Add a stop"
                variant="ghost"
                testID="itinerary-add"
                onPress={() => router.push({ pathname: "/search", params: { pick: "1", title: "Add a stop" } })}
              />
            )}
            <Text style={[ts.meta, styles.hint]}>
              Tap a stop to set its time. You can also long-press the map to add a stop.
            </Text>
          </View>
        )}
      </ScrollView>
      {/* The one primary action, pinned: move the group on. */}
      {canManage && event.next && (
        <StickyFooter>
          <Button label={`Next stop: ${event.next.label}`} testID="itinerary-next" onPress={next} />
        </StickyFooter>
      )}
    </Screen>
  );
}

const useStyles = makeStyles((colors, ts) => ({
  remove: { ...ts.meta, color: colors.dangerText, padding: 4 },
  actions: { gap: space.sm, marginTop: space.md },
  hint: { textAlign: "center", color: colors.textDim },
}));
