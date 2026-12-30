import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Share, Text, View } from "react-native";

import { GroupedCard, ListRow, NavHeader } from "@/components/layout";
import { Button, Screen } from "@/components/ui";
import { icons } from "@/components/Symbol";

import { BudFace } from "@/features/faces/BudFace";
import { space } from "@/constants/theme";
import { fontFamily } from "@/constants/fonts";
import { formatDistanceM, haversineMeters } from "@/lib/geo";
import { nudgeMessage } from "@/lib/invite";
import { formatDurationS } from "@/lib/time";
import { formatAgo, presenceLabel, presenceOf, staleAge, STALE_POS_MS, useMembersStore } from "@/stores/membersStore";
import { useRoomStore } from "@/stores/roomStore";
import { useRouteStore } from "@/stores/routeStore";
import { useSessionStore } from "@/stores/sessionStore";
import { useUiStore } from "@/stores/uiStore";
import { makeStyles, useTypeScale } from "@/theme";

// Per-member detail + focus sheet (issue #16): live presence, route ETA /
// remaining distance, navigate-to-them, and map focus (frames them and their
// route). Pure reads off the existing stores — no backend changes.
export default function MemberDetailScreen() {
  const styles = useStyles();
  const typeScale = useTypeScale();
  const router = useRouter();
  const { uid: rawUid } = useLocalSearchParams<{ uid: string }>();
  const uid = Array.isArray(rawUid) ? (rawUid[0] ?? "") : (rawUid ?? "");

  const room = useRoomStore((s) => s.room);
  const member = useMembersStore((s) => (uid ? s.members[uid] : undefined));
  const route = useRouteStore((s) => (uid ? s.routes[uid] : undefined));
  const focusUserIds = useUiStore((s) => s.focusUserIds);
  const units = useSessionStore((s) => s.units);
  const myUserId = useSessionStore((s) => s.userId);
  const myPos = useMembersStore((s) => (myUserId ? s.members[myUserId]?.pos : undefined));
  // Slow clock for presence/updated labels (matches the room screen tick).
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 5_000);
    return () => clearInterval(timer);
  }, []);

  if (!member) {
    return (
      <Screen>
        <NavHeader />
        <View style={styles.center}>
          <Text style={typeScale.section}>Member not found</Text>
          <Text style={styles.sub}>They may have left the trip.</Text>
        </View>
      </Screen>
    );
  }

  const state = presenceOf(member, nowMs);
  const isFocused = focusUserIds.includes(member.userId);
  const isHost = room?.host_id === member.userId;
  const isLeader = room?.mode === "leader" && room?.leader_id === member.userId;
  const distanceToMe =
    myPos && member.pos && myUserId !== member.userId
      ? haversineMeters(myPos.lat, myPos.lng, member.pos.lat, member.pos.lng)
      : null;

  // Their phone, not ours: say what likely happened and give the one fix.
  const lost =
    member.userId !== myUserId && member.role === "traveler" && (staleAge(member, nowMs) ?? 0) > STALE_POS_MS;

  const toggleFollow = () => {
    if (isFocused) {
      useUiStore.getState().setFocusUserIds(focusUserIds.filter((id) => id !== member.userId));
    } else {
      useUiStore.getState().setFocusUserIds([member.userId]);
      useUiStore.getState().setCameraMode("auto");
      router.back();
    }
  };

  return (
    <Screen>
      <NavHeader />
      <View style={styles.body}>
        <View>
          <View style={styles.header}>
            <BudFace userId={member.userId} name={member.name} size={72} />
            <Text style={typeScale.display}>{member.name}</Text>
            <Text style={styles.sub}>
              {[
                member.role === "spectator" ? "Spectator" : presenceLabel(state, member, nowMs),
                member.viaWeb ? "Browser" : null,
                isHost ? "Host" : null,
                isLeader ? "Leader" : null,
                distanceToMe != null ? `${formatDistanceM(distanceToMe, units)} from you` : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </Text>
          </View>

          <GroupedCard style={styles.card}>
            <ListRow
              icon={icons.navigate}
              title={
                route
                  ? `${formatDistanceM(route.distanceM, units)} · ETA ${formatDurationS(route.durationS)}`
                  : member.arrivedAt
                    ? "Arrived"
                    : "No route yet"
              }
              sub={
                route
                  ? route.source === "straightline"
                    ? "Route · straight-line estimate"
                    : "Route"
                  : member.arrivedAt
                    ? "No active route"
                    : "Waiting for a destination or position"
              }
              divider
            />
            <ListRow
              icon={icons.pin}
              title={
                member.pos
                  ? `Updated ${formatAgo(Math.max(0, nowMs - member.pos.atMs))}`
                  : "No position yet"
              }
              sub={
                member.pos
                  ? member.pos.speed != null
                    ? units === "mi"
                      ? `${(member.pos.speed * 2.237).toFixed(0)} mph`
                      : `${(member.pos.speed * 3.6).toFixed(0)} km/h`
                    : "Position"
                  : "Not shared yet"
              }
            />
          </GroupedCard>
          {lost && (
            <Text style={styles.lost} testID="member-lost">
              {member.viaWeb
                ? "This is where they last were. They joined from a browser, which shares only while the page is open."
                : "This is where they last were. Their phone may have no signal, or paused Buds to save battery."}
            </Text>
          )}
        </View>

        {/* Bottom-anchored: primary action lands in the thumb zone and the
            layout stays balanced instead of top-packing into a void. */}
        <View style={styles.actions}>
          {lost && room && (
            <Button
              label={member.viaWeb ? "Ask them to open the page" : "Ask them to open Buds"}
              variant="ghost"
              testID="member-nudge"
              onPress={() => void Share.share({ message: nudgeMessage(member.name, room.code, member.viaWeb) }).catch(() => {})}
            />
          )}
          {member.pos && member.userId !== myUserId && (
            <Button
              label="Navigate to them"
              a11yLabel={`Navigate to ${member.name} on the map`}
              testID="member-navigate"
              onPress={() => {
                useUiStore.getState().setNav({ kind: "member", userId: member.userId });
                router.back();
              }}
            />
          )}
          <Button
            label={isFocused ? "Stop focusing" : "Focus on map"}
            variant="ghost"
            testID="member-follow"
            onPress={toggleFollow}
          />
        </View>
      </View>
    </Screen>
  );
}

const useStyles = makeStyles((colors) => ({
  center: { flex: 1, justifyContent: "center" },
  body: { flex: 1 },
  header: { marginTop: space.lg, alignItems: "center", gap: 8 },
  sub: {
    color: colors.textDim,
    fontSize: 14,
    fontFamily: fontFamily.regular,
    marginTop: 4,
    textAlign: "center",
  },
  card: { marginTop: space.lg },
  lost: {
    color: colors.textDim,
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fontFamily.regular,
    marginTop: space.md,
    textAlign: "center",
  },
  actions: { marginTop: "auto", paddingTop: space.md },
}));
