import { memo, useMemo } from "react";
import { Pressable, Text, View } from "react-native";

import { Pair } from "@/components/Pair";
import { BudFace } from "@/features/faces/BudFace";
import { WaitingPeepArt } from "@/components/illustrations/WaitingPeepArt";
import { colorForUser, radius, space } from "@/constants/theme";
import { fontFamily } from "@/constants/fonts";

import type { DistanceUnit } from "@/lib/geo";
import type { MemberInsight } from "@/modes/types";
import { memberMeta, memberValue, sortMembers } from "@/features/room/sheetLogic";
import { presenceOf, staleAge } from "@/stores/membersStore";
import type { MemberLive } from "@/types/contracts";
import { makeStyles, useTypeScale } from "@/theme";
import { statusAge, statusLabel, type MemberStatus } from "@/features/room/statuses";

// The room's member list in Uber ride-list grammar (ref "Choose a trip"):
// one vertical row per person — face left, name + status, and the deciding
// number (ETA) right-aligned as the largest text. Rows sort by what needs
// attention: SOS, then soonest arrival, arrived last, spectators at the end.

interface MemberListProps {
  members: MemberLive[];
  myUserId: string | null;
  hostId: string | null;
  leaderId: string | null;
  insights: Record<string, MemberInsight>;
  sosUserIds: string[];
  /** Active quick statuses by user. */
  statuses?: Record<string, MemberStatus>;
  serverNowMs?: number;
  nowMs: number;
  units: DistanceUnit;
  onSelectMember?: (userId: string) => void;
  /** Tap a face: toggle them in the map focus (route-view 5.2). */
  onToggleFocus?: (userId: string) => void;
  /** Long-press a row: the member menu. */
  onLongPressMember?: (userId: string) => void;
  /** Focus-set members render selected (Uber selected-row border). */
  selectedIds?: string[];
  /**
   * Optional sections (event cars, variant "grouped"): each group's people
   * under a small heading, in the list's usual order; anyone left over
   * goes in a last section.
   */
  groups?: { key: string; title: string; userIds: string[] }[] | null;
  /** Heading for people in no group ("Not in a car"). */
  restTitle?: string;
}

export function MemberList({
  members,
  myUserId,
  hostId,
  leaderId,
  insights,
  sosUserIds,
  statuses,
  serverNowMs,
  nowMs,
  units,
  onSelectMember,
  onToggleFocus,
  onLongPressMember,
  selectedIds,
  groups,
  restTitle,
}: MemberListProps) {
  const styles = useStyles();
  const typeScale = useTypeScale();
  const selected = useMemo(() => new Set(selectedIds ?? []), [selectedIds]);
  const sos = useMemo(() => new Set(sosUserIds), [sosUserIds]);
  const sorted = useMemo(() => sortMembers(members, insights, sos), [members, insights, sos]);
  if (sorted.length === 0) {
    return (
      <View style={styles.empty}>
        <WaitingPeepArt width={84} />
        <Text style={typeScale.rowSub}>No one here yet — invite your buds.</Text>
      </View>
    );
  }
  const row = (m: MemberLive) => (
        <MemberRow
          key={m.userId}
          member={m}
          value={m.role === "spectator" ? null : memberValue(insights[m.userId], units)}
          meta={memberMeta(m, insights[m.userId], units, nowMs, {
            isMe: m.userId === myUserId,
            isHost: m.userId === hostId,
            isLeader: m.userId === leaderId,
            sos: sos.has(m.userId),
          })}
          isMe={m.userId === myUserId}
          sos={sos.has(m.userId)}
          status={statuses?.[m.userId] ? statusLine(statuses[m.userId], serverNowMs ?? nowMs) : null}
          faded={(() => {
            const s = presenceOf(m, nowMs);
            return s === "offline" || s === "reconnecting" || (s === "stationary" && staleAge(m, nowMs) != null);
          })()}
          selected={selected.has(m.userId)}
          onSelectMember={onSelectMember}
          // Spectators have no route to focus.
          onToggleFocus={m.role === "traveler" ? onToggleFocus : undefined}
          onLongPressMember={onLongPressMember}
        />
  );
  if (groups && groups.length > 0) {
    const placed = new Set(groups.flatMap((g) => g.userIds));
    const rest = sorted.filter((m) => !placed.has(m.userId));
    const sections = [
      ...groups.map((g) => ({ key: g.key, title: g.title, people: sorted.filter((m) => g.userIds.includes(m.userId)) })),
      ...(rest.length > 0 ? [{ key: "rest", title: restTitle ?? "Others", people: rest }] : []),
    ].filter((s) => s.people.length > 0);
    return (
      <View>
        {sections.map((s) => (
          <View key={s.key} testID={`member-group-${s.key}`}>
            <Text style={[typeScale.meta, styles.groupTitle]} accessibilityRole="header">
              {s.title}
            </Text>
            {s.people.map(row)}
          </View>
        ))}
      </View>
    );
  }
  // Alone and still on the way: say it's fine, they'll come. (Once you've
  // arrived the arrival card has the Pair; one per screen.)
  const waiting = sorted.length === 1 && sorted[0].userId === myUserId && sorted[0].arrivedAt == null;
  return (
    <View>
      {sorted.map(row)}
      {waiting && (
        <View style={styles.waiting} testID="member-waiting">
          <Pair pose="waiting" size={34} />
          <Text style={[typeScale.rowSub, styles.waitingText]}>Just you so far. Your buds show up here as they join.</Text>
        </View>
      )}
    </View>
  );
}

function statusLine(s: MemberStatus, serverNowMs: number): string {
  return `${statusLabel(s)} · ${statusAge(s.atMs, serverNowMs)}`;
}

const MemberRow = memo(function MemberRow({
  member: m,
  value,
  meta,
  isMe,
  sos,
  status,
  faded,
  selected,
  onSelectMember,
  onToggleFocus,
  onLongPressMember,
}: {
  member: MemberLive;
  value: string | null;
  meta: string;
  isMe: boolean;
  sos: boolean;
  /** "Need fuel · 2 min", or null. */
  status: string | null;
  faded: boolean;
  selected: boolean;
  onSelectMember?: (userId: string) => void;
  onToggleFocus?: (userId: string) => void;
  onLongPressMember?: (userId: string) => void;
}) {
  const styles = useStyles();
  const typeScale = useTypeScale();
  const name = isMe ? `${m.name} (you)` : m.name;
  return (
    <Pressable
      style={({ pressed }) => [
        styles.row,
        selected && styles.rowSelected,
        sos && styles.rowSos,
        pressed && onSelectMember && styles.pressed,
      ]}
      disabled={!onSelectMember && !onLongPressMember}
      accessibilityRole={onSelectMember ? "button" : undefined}
      accessibilityLabel={`${name}, ${status ? `${status}, ` : ""}${meta}${value ? `, ${value}` : ""}`}
      accessibilityHint={
        onSelectMember ? (onLongPressMember ? "Opens their details; long-press for more" : "Opens their details") : undefined
      }
      accessibilityState={onSelectMember ? { selected } : undefined}
      testID={onSelectMember ? `member-card-${m.userId}` : undefined}
      onPress={onSelectMember ? () => onSelectMember(m.userId) : undefined}
      delayLongPress={350}
      onLongPress={onLongPressMember ? () => onLongPressMember(m.userId) : undefined}
    >
      {/* Ring in the member's map color ties the row to their marker.
      Tapping the face toggles them in the map focus, like on the map. */}
      <Pressable
        style={({ pressed }) => [
          styles.avatarRing,
          { borderColor: colorForUser(m.userId) },
          faded && styles.faded,
          pressed && styles.pressed,
        ]}
        disabled={!onToggleFocus}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel={selected ? `Stop focusing on ${name}` : `Focus on ${name}'s route`}
        accessibilityState={{ selected }}
        testID={onToggleFocus ? `member-face-${m.userId}` : undefined}
        onPress={onToggleFocus ? () => onToggleFocus(m.userId) : undefined}
      >
        <BudFace userId={m.userId} name={m.name} size={40} />
      </Pressable>
      <View style={styles.body}>
        <Text style={typeScale.rowTitle} numberOfLines={1}>
          {name}
        </Text>
        <Text style={[typeScale.rowSub, sos && styles.sosText]} numberOfLines={2}>
          {meta}
        </Text>
        {status ? (
          <View style={styles.statusPill} testID={`member-status-${m.userId}`}>
            <Text style={styles.statusText} numberOfLines={1}>
              {status}
            </Text>
          </View>
        ) : null}
      </View>
      {value ? <Text style={[typeScale.value, styles.value]}>{value}</Text> : null}
    </Pressable>
  );
});

const useStyles = makeStyles((colors) => ({
  empty: { paddingVertical: space.md, alignItems: "center", gap: space.sm },
  waiting: { flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 12, paddingVertical: space.md },
  waitingText: { flex: 1 },
  groupTitle: { marginTop: space.md, marginBottom: space.xs },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    minHeight: 72,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radius.lg,
    borderWidth: 2,
    borderColor: "transparent",
  },
  // Uber's selected ride row: a white border, no layout shift (border is
  // always laid out, transparent when idle).
  rowSelected: { borderColor: colors.text },
  rowSos: { borderColor: colors.danger },
  pressed: { opacity: 0.75 },
  avatarRing: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  faded: { opacity: 0.45 },
  body: { flex: 1, flexShrink: 1, gap: 2 },
  statusPill: {
    alignSelf: "flex-start",
    marginTop: 4,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.accent,
  },
  statusText: { color: colors.text, fontSize: 13, fontFamily: fontFamily.semiBold },
  sosText: { color: colors.dangerText, fontFamily: fontFamily.semiBold },
  value: { marginLeft: space.sm },
}));
