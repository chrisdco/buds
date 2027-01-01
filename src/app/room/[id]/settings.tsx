import * as Linking from "expo-linking";
import { useState } from "react";
import { Platform, Pressable, ScrollView, Share, Switch, Text, View } from "react-native";

import { GroupedCard, IconTile, ListRow, NavHeader, SectionHeader, SelectableRow } from "@/components/layout";
import { BudFace } from "@/features/faces/BudFace";
import { icons } from "@/components/Symbol";
import { Button, Chip, ErrorText, Screen } from "@/components/ui";
import { colorForUser, space } from "@/constants/theme";

import { extendedExpiryIso } from "@/lib/expiry";
import { watchMessage } from "@/lib/invite";
import { TripIcon, TripIconPicker } from "@/features/trips/TripIcon";
import { TravelPicker } from "@/features/room/TravelPicker";
import { useVariant, useVariantsStore } from "@/lib/variants";
import { roomEmoji } from "@/lib/tripEmoji";
import { MODE_OPTIONS } from "@/modes/modeOptions";
import { requestBatteryOptimizationExemption } from "@/services/location/battery";
import { stopBackgroundUpdates } from "@/services/location/backgroundTask";
import { ensureBackgroundLocation, hasLocationPermission } from "@/services/location/permissions";
import { roomsRpc } from "@/services/rpc/rooms";
import { useMembersStore } from "@/stores/membersStore";
import { useRoomStore } from "@/stores/roomStore";
import { useSessionStore } from "@/stores/sessionStore";
import { useUiStore } from "@/stores/uiStore";
import { makeStyles, useColors, useTypeScale } from "@/theme";

/** Switch styled once for every toggle row on this screen. */
function Toggle({
  value,
  disabled,
  testID,
  label,
  onValueChange,
}: {
  value: boolean;
  disabled?: boolean;
  testID: string;
  label: string;
  onValueChange: (v: boolean) => void;
}) {
  const colors = useColors();
  return (
    <Switch
      value={value}
      disabled={disabled}
      testID={testID}
      accessibilityLabel={label}
      onValueChange={onValueChange}
      trackColor={{ true: colors.success, false: colors.raised }}
      thumbColor={colors.onStatus}
    />
  );
}

export default function RoomSettingsScreen() {
  const styles = useStyles();
  const ts = useTypeScale();
  const room = useRoomStore((s) => s.room);
  const myMemberId = useRoomStore((s) => s.myMemberId);
  const destRoom = useRoomStore((s) => s.destRoom);
  const destByMember = useRoomStore((s) => s.destByMember);
  const membersMap = useMembersStore((s) => s.members);
  const viewers = Object.values(useMembersStore((s) => s.viewers));
  const myUserId = useSessionStore((s) => s.userId);
  const backgroundSharing = useSessionStore((s) => s.backgroundSharing);
  const [error, setError] = useState<string | null>(null);
  const [pickingIcon, setPickingIcon] = useState(false);
  const mapPeople = useVariant("mapPeople", myUserId);

  if (!room) return null;
  const isHost = room.host_id === myUserId;
  const emoji = roomEmoji(room.settings);
  const webView = room.settings?.web_view === true;
  const webJoin = room.settings?.web_join === true;
  const me = myUserId ? membersMap[myUserId] : undefined;
  const members = Object.values(membersMap);
  const travelers = members.filter((m) => m.role === "traveler");
  const myDest = myMemberId ? destByMember[myMemberId] : undefined;

  const toggleBackgroundSharing = async (enabled: boolean) => {
    if (!enabled) {
      useSessionStore.getState().setBackgroundSharing(false);
      await stopBackgroundUpdates();
      return;
    }
    // Android: the trip's location service keeps running with the screen
    // off on "While using the app" alone, so there is nothing more to ask.
    if (Platform.OS === "android") {
      useSessionStore.getState().setBackgroundSharing(true);
      await requestBatteryOptimizationExemption();
      return;
    }
    // iOS needs "Always". Prime once: explain the ask before the OS dialog
    // appears — unless it's already allowed, then just turn it on.
    const session = useSessionStore.getState();
    const already = await hasLocationPermission("background");
    if (!already && !session.primedBackground) {
      session.setPrimed("background");
      const ok = await useUiStore.getState().requestConfirm({
        title: "Share with the screen off?",
        body: "Buds will ask for always-on location so your group keeps seeing you during the trip.",
        confirmLabel: "Continue",
        cancelLabel: "Not now",
        destructive: false,
      });
      if (!ok) return;
    }
    const granted = await ensureBackgroundLocation();
    if (!granted) {
      const open = await useUiStore.getState().requestConfirm({
        title: "Background location needed",
        body: "Allow location \"All the time\" in Settings so Buds can keep sharing with the screen off.",
        confirmLabel: "Open Settings",
        cancelLabel: "Not now",
        destructive: false,
      });
      if (open) void Linking.openSettings();
      return;
    }
    useSessionStore.getState().setBackgroundSharing(true);
    // Best-effort: ask Android to exempt Buds from battery optimization.
    await requestBatteryOptimizationExemption();
  };

  const guard = async (action: () => Promise<{ ok: boolean; error?: string }>) => {
    setError(null);
    const result = await action();
    if (!result.ok) {
      setError(
        result.error === "bad_expiry"
          ? "That expiry time isn't valid."
          : result.error === "bad_destination"
            ? "That destination isn't valid."
            : result.error === "network"
              ? "Couldn't reach the server — check your connection."
              : "That didn't work — only the host can change this.",
      );
    }
  };

  const setMode = (mode: (typeof MODE_OPTIONS)[number]["id"]) => {
    if (!isHost || mode === room.mode) return;
    void guard(() => roomsRpc.setMode(room.id, mode));
  };

  const setEmoji = (next: string | null) => {
    setPickingIcon(false);
    if (next !== emoji) void guard(() => roomsRpc.setMode(room.id, room.mode, { emoji: next }));
  };

  const kick = (userId: string, name: string) => {
    void (async () => {
      const ok = await useUiStore.getState().requestConfirm({
        title: `Remove ${name}?`,
        body: "They won't be able to rejoin this trip.",
        confirmLabel: "Remove",
        destructive: true,
      });
      if (ok) void guard(() => roomsRpc.kickMember(room.id, userId));
    })();
  };

  const endRoom = () => {
    void (async () => {
      const ok = await useUiStore.getState().requestConfirm({
        title: "End trip for everyone?",
        body: "This ends the trip for everyone in it.",
        confirmLabel: "End trip",
        destructive: true,
      });
      if (!ok) return;
      useRoomStore.getState().setEnding(room.id);
      const r = await roomsRpc.endRoom(room.id);
      if (!r.ok) useRoomStore.getState().setEnding(null);
    })();
  };

  const extendBy = (ms: number) =>
    void guard(() => roomsRpc.setExpiry(room.id, extendedExpiryIso(room.expires_at, ms, Date.now())));

  return (
    <Screen>
      <NavHeader title="Trip settings" />
      <ScrollView showsVerticalScrollIndicator={false}>
        <Text style={ts.rowSub}>
          {room.name} · code {room.code}
          {isHost ? "" : " · host controls are read-only"}
        </Text>

        {isHost && (
          <GroupedCard style={styles.iconCard}>
            <ListRow
              leading={<TripIcon emoji={emoji} mode={room.mode} />}
              title="Trip icon"
              sub="Everyone in the trip sees this"
              value={pickingIcon ? "Done" : "Change"}
              testID="settings-icon"
              onPress={() => setPickingIcon((p) => !p)}
            />
            {pickingIcon && (
              <View style={styles.iconPicker}>
                <TripIconPicker value={emoji} mode={room.mode} onChange={setEmoji} />
              </View>
            )}
          </GroupedCard>
        )}

        <SectionHeader title={isHost ? "Mode" : "Mode (host only)"} />
        <View accessibilityRole="radiogroup">
          {MODE_OPTIONS.map((m) => (
            <SelectableRow
              key={m.id}
              title={m.label}
              meta={m.blurb}
              selected={m.id === room.mode}
              leading={<IconTile icon={m.icon} round />}
              a11yLabel={`${m.label} mode`}
              a11yHint={m.blurb}
              testID={`settings-mode-${m.id}`}
              onPress={isHost ? () => setMode(m.id) : undefined}
            />
          ))}
        </View>

        {room.mode === "leader" && (
          <>
            <SectionHeader title="Leader" />
            <View style={styles.chips}>
              {/* Not browser guests: a closed tab would leave the convoy without a leader. */}
              {travelers.filter((m) => !m.viaWeb).map((m) => (
                <Chip
                  key={m.userId}
                  label={m.name}
                  selected={m.userId === room.leader_id}
                  onPress={() => isHost && void guard(() => roomsRpc.setLeader(room.id, m.userId))}
                />
              ))}
            </View>
          </>
        )}

        {me?.role === "traveler" && (
          <>
            <SectionHeader title="How you're travelling" />
            <TravelPicker roomId={room.id} />
            <SectionHeader title="Privacy" />
            <GroupedCard>
              <ListRow
                title="Share my location"
                sub={me.sharing ? "Sharing live" : "Paused — buds see your last position"}
                divider
                trailing={
                  <Toggle
                    value={me.sharing}
                    label="Share my location"
                    testID="settings-sharing"
                    onValueChange={(sharing) => void roomsRpc.setSharing(room.id, sharing)}
                  />
                }
              />
              <ListRow
                title="Screen-off sharing"
                sub="Keeps sharing when you lock your phone or switch apps"
                trailing={
                  <Toggle
                    value={backgroundSharing}
                    label="Keep sharing with the screen off"
                    testID="settings-background"
                    onValueChange={(enabled) => void toggleBackgroundSharing(enabled)}
                  />
                }
              />
            </GroupedCard>
            <Text style={[ts.meta, styles.note]}>
              Shows a notification while your trip is on. Turning it on also
              asks Android not to pause Buds to save battery.
            </Text>
          </>
        )}

        <SectionHeader title="People on the map" />
        <View style={styles.chips}>
          <Chip
            label="Faces"
            selected={mapPeople === "faces"}
            testID="settings-map-faces"
            onPress={() => useVariantsStore.getState().choose("mapPeople", "faces")}
          />
          <Chip
            label="Cars and scooters"
            selected={mapPeople === "vehicles"}
            testID="settings-map-vehicles"
            onPress={() => useVariantsStore.getState().choose("mapPeople", "vehicles")}
          />
        </View>
        <Text style={[ts.meta, styles.note]}>Only changes your own map.</Text>

        <SectionHeader title="Access" />
        <GroupedCard>
          <ListRow
            title="Lock trip"
            sub={room.locked ? "Nobody new can join" : "Open to joiners with the code"}
            trailing={
              <Toggle
                value={room.locked}
                disabled={!isHost}
                label="Lock trip"
                testID="settings-lock"
                onValueChange={(locked) => void guard(() => roomsRpc.lockRoom(room.id, locked))}
              />
            }
            divider
          />
          {/* Browser guests (0024): on for new trips; turning it off drops
          the ones who are in. */}
          <ListRow
            title="Join from a browser"
            sub="Friends without Buds share their location from the invite page, while it's open"
            divider
            trailing={
              <Toggle
                value={webJoin}
                disabled={!isHost}
                label="Let friends join from a browser"
                testID="settings-web-join"
                onValueChange={(on) =>
                  void guard(() => roomsRpc.setMode(room.id, room.mode, { web_join: on }))
                }
              />
            }
          />
          {/* Web viewer: people without Buds watch in a browser. Off by
          default; turning it off drops everyone watching (0017). */}
          <ListRow
            title="Watch in a browser"
            sub={
              webView
                ? "Anyone with the watch link can see the map. They don't share."
                : "For people without Buds, like iPhone friends"
            }
            divider={webView}
            trailing={
              <Toggle
                value={webView}
                disabled={!isHost}
                label="Let people watch in a browser"
                testID="settings-web-view"
                onValueChange={(on) =>
                  void guard(() => roomsRpc.setMode(room.id, room.mode, { web_view: on }))
                }
              />
            }
          />
          {webView && (
            <ListRow
              icon={icons.share}
              title="Share watch link"
              sub="Ends with the trip"
              testID="settings-share-watch"
              onPress={() => void Share.share({ message: watchMessage(room) })}
            />
          )}
        </GroupedCard>

        {viewers.length > 0 && (
          <>
            <SectionHeader title={`Watching in a browser · ${viewers.length}`} />
            <GroupedCard>
              {viewers.map((v, i) => (
                <ListRow
                  key={v.userId}
                  icon={icons.globe}
                  title={v.name}
                  sub="Sees the map, doesn't share"
                  divider={i < viewers.length - 1}
                  trailing={
                    isHost ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Stop ${v.name} watching`}
                        testID={`settings-kick-${v.userId}`}
                        hitSlop={12}
                        onPress={() => kick(v.userId, v.name)}
                      >
                        <Text style={styles.kick}>Remove</Text>
                      </Pressable>
                    ) : undefined
                  }
                />
              ))}
            </GroupedCard>
          </>
        )}

        {/* Expiry is visible to everyone; only the host can change it. */}
        <SectionHeader title="Expiry" />
        <Text style={[ts.rowSub, styles.expiry]}>
          {room.expires_at
            ? `Auto-closes ${new Date(room.expires_at).toLocaleString()}`
            : "No expiry set"}
        </Text>
        {isHost && (
          <View style={styles.chips}>
            <Chip label="+1 hour" selected={false} testID="settings-expiry-1h" onPress={() => extendBy(3_600_000)} />
            <Chip
              label="+4 hours"
              selected={false}
              testID="settings-expiry-4h"
              onPress={() => extendBy(4 * 3_600_000)}
            />
            {room.expires_at && (
              <Chip
                label="Remove limit"
                selected={false}
                testID="settings-expiry-none"
                onPress={() => void guard(() => roomsRpc.setExpiry(room.id, null))}
              />
            )}
          </View>
        )}

        {((destRoom && isHost) || myDest) && (
          <>
            <SectionHeader title="Destinations" />
            <GroupedCard>
              {destRoom && isHost && (
                <ListRow
                  icon={icons.flag}
                  title="Clear the trip's destination"
                  sub={destRoom.label}
                  divider={!!myDest}
                  onPress={() => void guard(() => roomsRpc.clearDestination(room.id))}
                />
              )}
              {myDest && (
                <ListRow
                  icon={icons.pin}
                  title="Clear my destination"
                  sub={myDest.label}
                  onPress={() => void roomsRpc.clearDestination(room.id, myMemberId)}
                />
              )}
            </GroupedCard>
          </>
        )}

        <SectionHeader title={`Members · ${members.length}`} />
        <GroupedCard>
          {members.map((m, i) => (
            <ListRow
              key={m.userId}
              title={m.name}
              sub={
                [
                  m.userId === room.host_id ? "Host" : null,
                  m.isCohost ? "Co-host" : null,
                  m.role === "spectator" ? "Spectator" : null,
                  m.viaWeb ? "Browser" : null,
                ]
                  .filter(Boolean)
                  .join(" · ") || null
              }
              divider={i < members.length - 1}
              leading={
                <View style={[styles.avatarRing, { borderColor: colorForUser(m.userId) }]}>
                  <BudFace userId={m.userId} name={m.name} size={36} />
                </View>
              }
              trailing={
                isHost && m.userId !== myUserId ? (
                  <View style={styles.memberActions}>
                    {/* Event rooms: co-hosts run the itinerary with you. */}
                    {room.kind === "event" && m.role === "traveler" && !m.viaWeb && (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={m.isCohost ? `Remove ${m.name} as co-host` : `Make ${m.name} a co-host`}
                        testID={`settings-cohost-${m.userId}`}
                        hitSlop={12}
                        onPress={() => void guard(() => roomsRpc.setCohost(room.id, m.userId, !m.isCohost))}
                      >
                        <Text style={styles.cohost}>{m.isCohost ? "Not co-host" : "Co-host"}</Text>
                      </Pressable>
                    )}
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Remove ${m.name} from the trip`}
                      testID={`settings-kick-${m.userId}`}
                      hitSlop={12}
                      onPress={() => kick(m.userId, m.name)}
                    >
                      <Text style={styles.kick}>Remove</Text>
                    </Pressable>
                  </View>
                ) : undefined
              }
            />
          ))}
        </GroupedCard>

        <ErrorText>{error}</ErrorText>
        {/* Destructive action sits alone at the end, spaced off the rest. */}
        {isHost && (
          <View style={styles.end}>
            <Button label="End trip for everyone" variant="danger" testID="settings-end" onPress={endRoom} />
          </View>
        )}
        <View style={styles.bottom} />
      </ScrollView>
    </Screen>
  );
}

const useStyles = makeStyles((colors, ts) => ({
  chips: { flexDirection: "row", flexWrap: "wrap" },
  iconCard: { marginTop: space.md },
  iconPicker: { paddingBottom: space.md },
  note: { marginTop: space.sm },
  expiry: { marginBottom: space.sm },
  // Member hue as a ring: wayfinding color ties the row to the map marker.
  avatarRing: { borderWidth: 2, borderRadius: 22, padding: 2 },
  kick: { ...ts.meta, color: colors.dangerText, padding: 4 },
  cohost: { ...ts.meta, color: colors.text, padding: 4 },
  memberActions: { flexDirection: "row", alignItems: "center", gap: 8 },
  end: { marginTop: space.lg },
  bottom: { height: space.xl },
}));
