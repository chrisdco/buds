import * as Linking from "expo-linking";
import { useEffect, useState } from "react";
import { ScrollView, Share, Text, View } from "react-native";

import { GroupedCard, ListRow, NavHeader, SectionHeader } from "@/components/layout";
import { AppSymbol, icons } from "@/components/Symbol";
import { Button, Screen } from "@/components/ui";
import { space } from "@/constants/theme";
import { BudFace } from "@/features/faces/BudFace";
import { myReadiness, readyList, type ReadyLevel } from "@/features/room/ready";
import { TravelPicker } from "@/features/room/TravelPicker";
import { nudgeMessage } from "@/lib/invite";
import { requestBatteryOptimizationExemption } from "@/services/location/battery";
import { hasLocationPermission } from "@/services/location/permissions";
import { recheckPhone } from "@/services/realtime/roomChannel";
import { roomsRpc } from "@/services/rpc/rooms";
import { useMembersStore } from "@/stores/membersStore";
import { useRoomStore } from "@/stores/roomStore";
import { useSessionStore } from "@/stores/sessionStore";
import { makeStyles, useColors, useTypeScale } from "@/theme";

// Before you leave: who the group can really see, and who may drop off once
// phones go into pockets. Your own problem comes with a button; for a bud
// there's a message to send.
export default function ReadyScreen() {
  const styles = useStyles();
  const colors = useColors();
  const ts = useTypeScale();
  const room = useRoomStore((s) => s.room);
  const members = useMembersStore((s) => s.members);
  const connected = useRoomStore((s) => s.connection === "connected");
  const myUserId = useSessionStore((s) => s.userId);
  const backgroundSharing = useSessionStore((s) => s.backgroundSharing);
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 5_000);
    return () => clearInterval(t);
  }, []);
  if (!room) return null;

  const list = readyList(Object.values(members), nowMs, { connected, myUserId });
  const me = myUserId ? members[myUserId] : undefined;
  const mine = list.find(({ m }) => m.userId === myUserId);
  const others = list.filter(({ m }) => m.userId !== myUserId);
  const ready = list.filter(({ r }) => r.level === "ok").length;

  const mark = (level: ReadyLevel) => {
    const icon = level === "ok" ? icons.check : icons.warning;
    const tint = level === "ok" ? colors.success : level === "warn" ? colors.warning : colors.dangerText;
    return <AppSymbol name={icon} fallback={icon.fallback} size={22} tintColor={tint} />;
  };

  // One thing to press for my own problem.
  const fix = !me || !connected
    ? null
    : !me.sharing
      ? { label: "Share my location", run: () => void roomsRpc.setSharing(room.id, true) }
      : !me.pos
        ? {
            label: "Check location settings",
            run: () => void hasLocationPermission("foreground").then((ok) => (ok ? setNowMs(Date.now()) : Linking.openSettings())),
          }
        : me.risk
          ? !backgroundSharing
            ? { label: "Share with the screen off", run: () => void useSessionStore.getState().setBackgroundSharing(true) }
            : { label: "Keep Buds running", run: () => void requestBatteryOptimizationExemption().then(recheckPhone) }
          : null;

  return (
    <Screen>
      <NavHeader title="Ready to go?" />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        <Text style={ts.section} accessibilityRole="header">
          {!connected ? "You're offline" : ready === list.length ? "Everyone is set" : `${ready} of ${list.length} are set`}
        </Text>
        <Text style={[ts.rowSub, styles.sub]}>{connected
            ? "Check before you leave. It's harder to fix on the road."
            : "Buds can't check the others until you're back online."}</Text>

        {mine && (
          <GroupedCard>
            <ListRow
              leading={<BudFace userId={mine.m.userId} name={mine.m.name} size={36} />}
              title="You"
              sub={myReadiness(mine.r).text}
              trailing={mark(mine.r.level)}
              testID="ready-me"
            />
            {fix && (
              <View style={styles.fix}>
                <Button label={fix.label} size="compact" testID="ready-fix" onPress={fix.run} />
              </View>
            )}
          </GroupedCard>
        )}

        {others.length > 0 && (
          <>
            <SectionHeader title="Your buds" />
            <GroupedCard>
              {others.map(({ m, r }, i) => (
                <ListRow
                  key={m.userId}
                  leading={<BudFace userId={m.userId} name={m.name} size={36} />}
                  title={m.name}
                  sub={r.level === "off" ? `${r.text}. Tap to message them` : r.text}
                  trailing={mark(r.level)}
                  divider={i < others.length - 1}
                  testID={`ready-${m.userId}`}
                  onPress={
                    r.level === "off"
                      ? () => void Share.share({ message: nudgeMessage(m.name, room.code, m.viaWeb) }).catch(() => {})
                      : undefined
                  }
                />
              ))}
            </GroupedCard>
          </>
        )}

        {me?.role === "traveler" && (
          <>
            <SectionHeader title="How you're travelling" />
            <TravelPicker roomId={room.id} />
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const useStyles = makeStyles(() => ({
  scroll: { paddingTop: space.sm, paddingBottom: space.xl },
  sub: { marginTop: space.xs, marginBottom: space.lg },
  fix: { paddingHorizontal: space.md, paddingBottom: space.md },
}));
