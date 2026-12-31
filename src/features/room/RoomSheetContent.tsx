import { memo } from "react";
import { Pressable, Text, View } from "react-native";

import { PressScale } from "@/components/PressScale";
import { ListRow } from "@/components/layout";
import { AppSymbol, icons } from "@/components/Symbol";
import { Button } from "@/components/ui";
import { radius, space } from "@/constants/theme";
import { fontFamily } from "@/constants/fonts";

import type { PrimaryAction } from "@/features/room/sheetLogic";
import { makeStyles, useColors, useTypeScale } from "@/theme";

export { primaryAction } from "@/features/room/sheetLogic";

// The room sheet's parts in Uber "Choose a trip" grammar: a real title with
// one meta line (not a 13pt pill), a destination row, the member list (see
// MemberList), room facts as plain rows at full detent, and ONE pinned CTA
// that follows the trip's state.

const ACTION_LABEL: Record<PrimaryAction, string> = {
  checkin: "I'm here",
  navigate: "Navigate",
  setDest: "Set a destination",
  invite: "Invite buds",
  endTrip: "End trip",
  leave: "Leave trip",
};

/** Title block: the room, then one line of live status, then progress. */
export const SheetHeader = memo(function SheetHeader({
  title,
  status,
  meta,
  progress,
  legend,
  onLegend,
  onInvite,
  onSettings,
}: {
  title: string;
  status: string | null;
  meta: string | null;
  progress: { arrived: number; total: number } | null;
  /** Route-view legend ("Showing 3 of 8 · Stragglers"); null hides it. */
  legend?: string | null;
  /** Legend tap: bring the lens chips back into view. */
  onLegend?: () => void;
  onInvite: () => void;
  onSettings: () => void;
}) {
  const styles = useStyles();
  const typeScale = useTypeScale();
  const ratio =
    progress && progress.total > 0 ? Math.min(1, Math.max(0, progress.arrived / progress.total)) : null;
  return (
    <View style={styles.header}>
      <View style={styles.headerRow}>
        <View style={styles.headerText}>
          <Text style={typeScale.sheetTitle} numberOfLines={1} accessibilityRole="header">
            {title}
          </Text>
          {status ? (
            <Text style={[typeScale.rowSub, styles.status]} numberOfLines={2}>
              {status}
            </Text>
          ) : null}
        </View>
        <CircleButton icon={icons.share} label="Invite buds" testID="room-invite" onPress={onInvite} />
        <CircleButton icon={icons.settings} label="Trip settings" testID="room-settings" onPress={onSettings} />
      </View>
      {ratio != null && (
        <View
          style={styles.track}
          accessibilityRole="progressbar"
          accessibilityValue={{ now: progress!.arrived, max: progress!.total }}
        >
          <View style={[styles.fill, { flex: ratio }]} />
          <View style={{ flex: 1 - ratio }} />
        </View>
      )}
      {legend ? (
        <Pressable
          style={({ pressed }) => [styles.legend, pressed && styles.legendPressed]}
          disabled={!onLegend}
          accessibilityRole="button"
          accessibilityLabel={legend}
          accessibilityHint="Shows the map view chips"
          testID="lens-legend"
          hitSlop={6}
          onPress={onLegend}
        >
          <View style={styles.legendDot} />
          <Text style={[typeScale.meta, styles.legendText]} numberOfLines={1}>
            {legend}
          </Text>
        </Pressable>
      ) : null}
      {meta ? (
        <Text style={[typeScale.meta, styles.meta]} numberOfLines={1}>
          {meta}
        </Text>
      ) : null}
    </View>
  );
});

function CircleButton({
  icon,
  label,
  testID,
  onPress,
}: {
  icon: (typeof icons)[keyof typeof icons];
  label: string;
  testID: string;
  onPress: () => void;
}) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <PressScale
      style={styles.circle}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
      hitSlop={4}
      onPress={onPress}
    >
      <AppSymbol name={icon} fallback={icon.fallback} size={20} tintColor={colors.text} />
    </PressScale>
  );
}

/**
 * "Where to?" inside the sheet: a search-styled row when you may set the
 * destination, a plain row when you're just heading somewhere, nothing for
 * spectators with no destination (Uber hides what you can't do).
 */
export function DestinationRow({
  label,
  canSet,
  onSearch,
}: {
  label: string | null;
  canSet: boolean;
  onSearch: () => void;
}) {
  const styles = useStyles();
  const colors = useColors();
  if (canSet) {
    return (
      <Pressable
        style={({ pressed }) => [styles.search, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={label ? `Change destination, currently ${label}` : "Search for a destination"}
        accessibilityHint="Searches places, then fine-tune the pin"
        testID="room-dest-search"
        onPress={onSearch}
      >
        <AppSymbol name={icons.search} fallback={icons.search.fallback} size={20} tintColor={colors.text} />
        <Text style={[styles.searchText, !label && styles.searchPlaceholder]} numberOfLines={1}>
          {label ?? "Where to?"}
        </Text>
      </Pressable>
    );
  }
  if (!label) return null;
  return <ListRow icon={icons.flag} title={label} sub="Destination" />;
}

/** Before leaving: how many the group can really see. Gone once everyone is fine. */
export function ReadyRow({ ready, total, onPress }: { ready: number; total: number; onPress: () => void }) {
  return (
    <ListRow
      icon={icons.check}
      title="Ready to go?"
      sub={`${ready} of ${total} sharing without a problem`}
      chevron
      onPress={onPress}
      testID="room-ready"
    />
  );
}

/** Full-detent facts + room actions as plain rows (no stacked buttons). */
export const RoomFacts = memo(function RoomFacts({
  code,
  copied,
  travelerCount,
  spectatorCount,
  onCopyCode,
  onInvite,
  onSettings,
  onLeave,
  onReady,
  onDriveView,
  onSendEtas,
  routeMap,
}: {
  code: string;
  copied: boolean;
  travelerCount: number;
  spectatorCount: number;
  onCopyCode: () => void;
  onInvite: () => void;
  onSettings: () => void;
  onLeave: () => void;
  /** Null hides the row: nothing to do or show there now. */
  onReady: (() => void) | null;
  onDriveView: (() => void) | null;
  onSendEtas: (() => void) | null;
  routeMap: { sub: string; onPress?: () => void } | null;
}) {
  const styles = useStyles();
  return (
    <View style={styles.facts}>
      {onSendEtas && (
        <ListRow
          icon={icons.clock}
          title="Send everyone's times"
          sub="As plain text, to a WhatsApp group"
          chevron
          divider
          onPress={onSendEtas}
          testID="room-send-etas"
        />
      )}
      {onDriveView && (
        <ListRow
          icon={icons.navigate}
          title="Drive view"
          sub="See the road from behind you"
          chevron
          divider
          onPress={onDriveView}
          testID="room-drive-view"
        />
      )}
      {routeMap && (
        <ListRow
          icon={icons.download}
          title="Save the map for this route"
          sub={routeMap.sub}
          divider
          onPress={routeMap.onPress}
          testID="room-save-route"
        />
      )}
      {onReady && (
        <ListRow
          icon={icons.check}
          title="Ready to go?"
          sub="Who is really sharing"
          chevron
          divider
          onPress={onReady}
          testID="room-facts-ready"
        />
      )}
      <ListRow
        icon={icons.code}
        title="Trip code"
        sub={copied ? "Copied" : "Tap to copy"}
        value={code}
        divider
        onPress={onCopyCode}
        a11yLabel={`Trip code ${code}, copy`}
        testID="room-copy-code"
      />
      <ListRow
        icon={icons.group}
        title="Invite buds"
        sub={`${travelerCount} traveler${travelerCount === 1 ? "" : "s"}${
          spectatorCount > 0 ? ` · ${spectatorCount} watching` : ""
        }`}
        chevron
        divider
        onPress={onInvite}
      />
      <ListRow icon={icons.settings} title="Trip settings" chevron divider onPress={onSettings} />
      <ListRow
        icon={icons.back}
        title="Leave trip"
        destructive
        onPress={onLeave}
        testID="room-leave-row"
      />
    </View>
  );
});

/** The pinned CTA: one full-width primary. Invite lives in the sheet header. */
export function SheetFooter({ action, onAction }: { action: PrimaryAction; onAction: () => void }) {
  return <Button label={ACTION_LABEL[action]} testID={`room-cta-${action}`} onPress={onAction} />;
}

const useStyles = makeStyles((colors) => ({
  pressed: { opacity: 0.7 },
  header: { paddingBottom: space.sm },
  headerRow: { flexDirection: "row", alignItems: "flex-start", gap: space.sm },
  headerText: { flex: 1, flexShrink: 1 },
  status: { marginTop: 2 },
  meta: { marginTop: space.sm },
  legend: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: space.sm, alignSelf: "flex-start" },
  legendPressed: { opacity: 0.7 },
  legendDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.accent },
  legendText: { color: colors.text },
  circle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.surfaceAlt,
    alignItems: "center",
    justifyContent: "center",
  },
  track: {
    flexDirection: "row",
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.surfaceAlt,
    marginTop: space.md,
    overflow: "hidden",
  },
  fill: { backgroundColor: colors.text, borderRadius: 2 },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    minHeight: 52,
    marginBottom: space.sm,
  },
  searchText: { color: colors.text, fontSize: 17, fontFamily: fontFamily.semiBold, flex: 1 },
  searchPlaceholder: { color: colors.textDim, fontFamily: fontFamily.medium },
  facts: { marginTop: space.md },
}));
