import { useState } from "react";
import { Pressable, ScrollView, Switch, Text, View } from "react-native";

import { GroupedCard, ListRow, NavHeader, SectionHeader, StickyFooter } from "@/components/layout";
import { Button, ErrorText, Screen, TextField } from "@/components/ui";
import { space } from "@/constants/theme";
import { MAX_EVENT_CARS, carGroups, myCar, parseCars, unseated, type CarGroup } from "@/features/event/cars";
import { canManageEvent } from "@/features/event/itinerary";
import { roomsRpc } from "@/services/rpc/rooms";
import { useMembersStore } from "@/stores/membersStore";
import { useRoomStore } from "@/stores/roomStore";
import { useSessionStore } from "@/stores/sessionStore";
import { useUiStore } from "@/stores/uiStore";
import { useVariant, useVariantsStore } from "@/lib/variants";
import { makeStyles, useColors, useTypeScale } from "@/theme";
import type { MemberLive } from "@/types/contracts";

// Cars in an event (E3): who rides with whom, and who drives. Anyone can
// join a car or say they're driving; the host and co-hosts add and remove
// cars and move people (tap a person, then "Put them here"). A passenger
// whose driver is sharing can stop sharing: the car is on the map already.
export default function CarsScreen() {
  const styles = useStyles();
  const ts = useTypeScale();
  const room = useRoomStore((s) => s.room);
  const membersMap = useMembersStore((s) => s.members);
  const myUserId = useSessionStore((s) => s.userId);
  const [name, setName] = useState("");
  const [moving, setMoving] = useState<MemberLive | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const members = Object.values(membersMap);
  const groups = carGroups(room, members);
  const loose = unseated(room, members);
  const mine = myCar(groups, myUserId);
  const me = myUserId ? membersMap[myUserId] : undefined;
  const canManage = canManageEvent(room, myUserId, membersMap);
  const isTraveler = me?.role === "traveler";
  const colors = useColors();
  const carsMap = useVariant("carsMap", myUserId);
  const carsSheet = useVariant("carsSheet", myUserId);
  const choose = useVariantsStore((s) => s.choose);

  const guard = async (action: () => Promise<{ ok: boolean; error?: string }>) => {
    setError(null);
    const r = await action();
    if (!r.ok) {
      setError(
        r.error === "too_many_cars"
          ? `An event can have up to ${MAX_EVENT_CARS} cars.`
          : r.error === "bad_name"
            ? "Give the car a name."
            : r.error === "network"
              ? "Couldn't reach Buds. Check your connection."
              : "That didn't work. Only the host and co-hosts can move other people.",
      );
    }
    return r.ok;
  };

  if (!room || room.kind !== "event") {
    return (
      <Screen>
        <NavHeader title="Cars" />
        <Text style={ts.body}>Cars are for event rooms.</Text>
      </Screen>
    );
  }

  const addCar = async () => {
    setBusy(true);
    const ok = await guard(() => roomsRpc.addEventCar(room.id, name));
    setBusy(false);
    if (ok) setName("");
  };

  const removeCar = async (car: CarGroup) => {
    const ok = await useUiStore.getState().requestConfirm({
      title: `Remove ${car.name}?`,
      body: car.riders.length > 0 ? "Everyone in it goes back to not being in a car." : "It has nobody in it.",
      confirmLabel: "Remove car",
      destructive: true,
    });
    if (ok) void guard(() => roomsRpc.removeEventCar(room.id, car.id));
  };

  const put = (userId: string, carId: string | null, driver: boolean) => {
    setMoving(null);
    void guard(() => roomsRpc.setMemberCar(room.id, userId, carId, driver));
  };

  const driverSharesForMe =
    mine != null && mine.driver != null && mine.driver.userId !== myUserId && mine.driver.sharing && me?.sharing;

  const personRow = (m: MemberLive, car: CarGroup | null, last: boolean) => {
    const isMe = m.userId === myUserId;
    const role = car ? (m.carRole === "driver" ? "Driving" : "Passenger") : null;
    return (
      <ListRow
        key={m.userId}
        title={isMe ? `${m.name} (you)` : m.name}
        sub={[role, m.sharing ? null : "Not sharing"].filter(Boolean).join(" · ") || null}
        divider={!last}
        testID={`cars-person-${m.userId}`}
        // Host and co-hosts pick someone up to move them.
        onPress={canManage ? () => setMoving(moving?.userId === m.userId ? null : m) : undefined}
        trailing={moving?.userId === m.userId ? <Text style={styles.picked}>Moving</Text> : undefined}
      />
    );
  };

  return (
    <Screen>
      <NavHeader title="Cars" />
      <ScrollView showsVerticalScrollIndicator={false}>
        <Text style={[ts.body, styles.lead]}>
          {canManage
            ? "Tap a person, then pick their car. Each car shows on the map as its driver."
            : "Pick the car you're in. Each car shows on the map as its driver."}
        </Text>

        {driverSharesForMe && mine?.driver && (
          <View style={styles.notice}>
            <Text style={ts.rowTitle}>{`${mine.driver.name} is sharing for ${mine.name}`}</Text>
            <Text style={ts.rowSub}>{"You can stop sharing and save battery. You'll still see everyone."}</Text>
            <Button
              label="Stop my sharing"
              variant="ghost"
              size="compact"
              testID="cars-stop-sharing"
              onPress={() => void guard(() => roomsRpc.setSharing(room.id, false))}
            />
          </View>
        )}

        {groups.map((car) => {
          const meHere = mine?.id === car.id;
          return (
            <View key={car.id}>
              <SectionHeader
                title={`${car.name} · ${car.riders.length}`}
                onMore={canManage ? () => void removeCar(car) : undefined}
                moreLabel="Remove"
              />
              {car.riders.length > 0 ? (
                <GroupedCard>{car.riders.map((m, i) => personRow(m, car, i === car.riders.length - 1))}</GroupedCard>
              ) : (
                <Text style={[ts.meta, styles.empty]}>Nobody yet</Text>
              )}
              <View style={styles.carActions}>
                {moving ? (
                  <>
                    <Chipish
                      label={`Put ${moving.name} here`}
                      testID={`cars-put-${car.id}`}
                      onPress={() => put(moving.userId, car.id, false)}
                    />
                    {car.driver?.userId !== moving.userId && (
                      <Chipish
                        label={`${moving.name} drives`}
                        testID={`cars-put-driver-${car.id}`}
                        onPress={() => put(moving.userId, car.id, true)}
                      />
                    )}
                  </>
                ) : isTraveler && myUserId ? (
                  <>
                    {!meHere && (
                      <Chipish
                        label="Join"
                        testID={`cars-join-${car.id}`}
                        onPress={() => put(myUserId, car.id, false)}
                      />
                    )}
                    {me?.carRole !== "driver" || !meHere ? (
                      <Chipish
                        label="I'm driving"
                        testID={`cars-drive-${car.id}`}
                        onPress={() => put(myUserId, car.id, true)}
                      />
                    ) : null}
                    {meHere && (
                      <Chipish
                        label="Leave car"
                        testID={`cars-leave-${car.id}`}
                        onPress={() => put(myUserId, null, false)}
                      />
                    )}
                  </>
                ) : null}
              </View>
            </View>
          );
        })}

        {loose.length > 0 && (
          <>
            <SectionHeader title={groups.length > 0 ? "Not in a car" : "Everyone"} />
            <GroupedCard>{loose.map((m, i) => personRow(m, null, i === loose.length - 1))}</GroupedCard>
            {moving && moving.carId && (
              <View style={styles.carActions}>
                <Chipish
                  label={`Take ${moving.name} out of their car`}
                  testID="cars-unseat"
                  onPress={() => put(moving.userId, null, false)}
                />
              </View>
            )}
          </>
        )}

        {canManage && parseCars(room.cars).length < MAX_EVENT_CARS && (
          <>
            <SectionHeader title="Add a car" />
            <TextField
              value={name}
              onChangeText={setName}
              placeholder="Rohan's Swift"
              maxLength={40}
              returnKeyType="done"
              onSubmitEditing={() => void addCar()}
              testID="cars-name"
            />
          </>
        )}
        <ErrorText>{error}</ErrorText>

        {/* Layout variants (docs/design-variants.md): your phone, your pick. */}
        {groups.length > 0 && (
          <>
            <SectionHeader title="How cars look" />
            <GroupedCard>
              <ListRow
                title="One marker per car"
                sub="The driver stands for the car on the map"
                divider
                trailing={
                  <Switch
                    value={carsMap === "perCar"}
                    testID="cars-variant-map"
                    accessibilityLabel="One marker per car"
                    onValueChange={(on) => choose("carsMap", on ? "perCar" : "everyone")}
                    trackColor={{ true: colors.success, false: colors.raised }}
                    thumbColor={colors.onStatus}
                  />
                }
              />
              <ListRow
                title="Group the list by car"
                sub="When you pull the room sheet up"
                trailing={
                  <Switch
                    value={carsSheet === "grouped"}
                    testID="cars-variant-sheet"
                    accessibilityLabel="Group the list by car"
                    onValueChange={(on) => choose("carsSheet", on ? "grouped" : "flat")}
                    trackColor={{ true: colors.success, false: colors.raised }}
                    thumbColor={colors.onStatus}
                  />
                }
              />
            </GroupedCard>
          </>
        )}
      </ScrollView>
      {canManage && (
        <StickyFooter>
          <Button label="Add car" busy={busy} testID="cars-add" onPress={() => void addCar()} />
        </StickyFooter>
      )}
    </Screen>
  );
}

/** Quiet secondary action: stadium, one pill language with the map chips. */
function Chipish({ label, testID, onPress }: { label: string; testID: string; onPress: () => void }) {
  const styles = useStyles();
  return (
    <Pressable
      style={({ pressed }) => [styles.chip, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
      hitSlop={4}
      onPress={onPress}
    >
      <Text style={styles.chipText}>{label}</Text>
    </Pressable>
  );
}

const useStyles = makeStyles((colors, ts) => ({
  lead: { color: colors.textDim, marginTop: space.sm },
  notice: {
    marginTop: space.md,
    padding: space.md,
    borderRadius: 16,
    backgroundColor: colors.surfaceAlt,
    gap: 4,
  },
  empty: { color: colors.textDim, paddingVertical: space.sm },
  picked: { ...ts.meta, color: colors.text },
  carActions: { flexDirection: "row", flexWrap: "wrap", gap: space.sm, marginTop: space.sm },
  chip: {
    borderRadius: 999,
    backgroundColor: colors.surfaceAlt,
    paddingHorizontal: 14,
    minHeight: 36,
    justifyContent: "center",
  },
  chipText: { ...ts.rowTitle, fontSize: 14 },
  pressed: { opacity: 0.7 },
}));
