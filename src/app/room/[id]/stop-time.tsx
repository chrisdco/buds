import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { ScrollView, Text, View } from "react-native";

import { NavHeader, SectionHeader, StickyFooter } from "@/components/layout";
import { Button, ErrorText, Screen } from "@/components/ui";
import { space } from "@/constants/theme";
import { eventState } from "@/features/event/itinerary";
import { WhenPicker } from "@/features/planned/WhenPicker";
import { roomsRpc } from "@/services/rpc/rooms";
import { useRoomStore } from "@/stores/roomStore";
import { makeStyles, useTypeScale } from "@/theme";

// Planned time for one stop (E2): drives "Leave by" and the leg reminder
// for everyone. Host and co-hosts; the server checks.
export default function StopTimeScreen() {
  const styles = useStyles();
  const ts = useTypeScale();
  const router = useRouter();
  const { idx: rawIdx } = useLocalSearchParams<{ idx: string }>();
  const idx = Number(rawIdx);
  const room = useRoomStore((s) => s.room);
  const stop = eventState(room)?.stops[idx];
  const [atMs, setAtMs] = useState<number | null>(stop?.atMs ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!room || !stop) {
    return (
      <Screen>
        <NavHeader title="Stop time" />
        <Text style={ts.body}>{"That stop isn't on the itinerary any more."}</Text>
      </Screen>
    );
  }

  const save = async (value: number | null) => {
    setBusy(true);
    setError(null);
    const r = await roomsRpc.setEventStopTime(room.id, idx, value != null ? new Date(value).toISOString() : null);
    setBusy(false);
    if (!r.ok) {
      setError(r.error === "network" ? "Couldn't reach Buds. Check your connection." : "Couldn't save the time.");
      return;
    }
    router.back();
  };

  return (
    <Screen>
      <NavHeader title={stop.label} />
      <ScrollView showsVerticalScrollIndicator={false}>
        <Text style={[ts.body, styles.lead]}>
          When should everyone be there? Buds works out when each person needs to leave and reminds them.
        </Text>
        <SectionHeader title="Time" />
        <WhenPicker atMs={atMs} testID="stop-time" onChange={setAtMs} />
        <ErrorText>{error}</ErrorText>
        {stop.atMs != null && (
          <View style={styles.actions}>
            <Button label="No set time" variant="ghost" testID="stop-time-clear" onPress={() => void save(null)} />
          </View>
        )}
      </ScrollView>
      <StickyFooter>
        <Button label="Save time" busy={busy} testID="stop-time-save" onPress={() => void save(atMs)} />
      </StickyFooter>
    </Screen>
  );
}

const useStyles = makeStyles((colors) => ({
  lead: { color: colors.textDim, marginTop: space.sm },
  actions: { gap: space.sm, marginTop: space.lg },
}));
