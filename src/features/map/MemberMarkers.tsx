import { Marker } from "@maplibre/maplibre-react-native";
import { memo, useMemo } from "react";
import { Pressable, Text, View } from "react-native";

import { BudFace } from "@/features/faces/BudFace";
import { colorForUser, onHue } from "@/constants/theme";
import { fontFamily } from "@/constants/fonts";
import { formatAgo, presenceOf, staleAge } from "@/stores/membersStore";
import { useRouteStore } from "@/stores/routeStore";
import type { MemberLive } from "@/types/contracts";
import { makeStyles } from "@/theme";

import { placeOnRoute, useGlidingPosition } from "./glide";
import { Vehicle, vehicleImage, VehicleImages } from "./VehicleLayer";

interface MemberMarkersProps {
  members: MemberLive[];
  nowMs: number;
  /** Self marker gets the Maps-style treatment (accent halo). */
  myUserId?: string | null;
  /** Focused members get a bright ring (subset-focus set). */
  selectedIds?: string[];
  /** Toggles focus membership; omitted = markers not tappable. */
  onToggleFocus?: (userId: string) => void;
  /** Long-press: the member menu ("Only them", navigate, details). */
  onLongPressMember?: (userId: string) => void;
  /** Faces the lens hides: kept on the map, dimmed (route-view 4.1). */
  dimmedIds?: ReadonlySet<string>;
  /** Route ETA (seconds) per member, shown as a chip in the name pill. */
  etaByUser?: Record<string, number>;
  /** Active quick status per user (label), drawn under the name. */
  statusByUser?: Record<string, { label: string; help: boolean }>;
  /** The native location puck is drawing you: skip your own face. */
  hideSelf?: boolean;
  /** Show people as the car or scooter they travel in (docs/car-view.md). */
  vehicles?: boolean;
  /** The map is covered: put people where they are, without gliding. */
  still?: boolean;
}

/** Drawn as a vehicle: on the way, and not on foot. */
export function showsVehicle(m: MemberLive): boolean {
  return m.go !== "walk" && m.arrivedAt == null && m.role === "traveler";
}

const FACE = 30;
const PILL_FACE = 18;
const RING = 3;
const DOT = FACE + RING * 2 + 4; // face + color ring + white edge

// The same face a member has in every list, ringed in their map
// color so face, ring and route line all say "this is Asha". Memoized: the
// face is heavy and only depends on who it is, not on position ticks.
const Face = memo(function Face({ userId, name }: { userId: string; name: string }) {
  return <BudFace userId={userId} name={name} size={FACE} />;
});

export function MemberMarkers({
  members,
  nowMs,
  myUserId,
  selectedIds,
  onToggleFocus,
  onLongPressMember,
  dimmedIds,
  etaByUser,
  statusByUser,
  hideSelf,
  vehicles,
  still = false,
}: MemberMarkersProps) {
  const selected = new Set(selectedIds ?? []);
  // Each face is its own memoized marker: a position tick re-renders only
  // the person who moved (the store keeps everyone else's object as-is),
  // not every native marker view on the map.
  return (
    <>
      {vehicles && <VehicleImages />}
      {members
        .filter((m) => m.pos && !(hideSelf && m.userId === myUserId))
        .map((m) => {
          const isSelected = selected.has(m.userId);
          const state = presenceOf(m, nowMs);
          const age = state === "reconnecting" ? null : staleAge(m, nowMs);
          return (
            <MemberMarker
              key={m.userId}
              m={m}
              state={state}
              ageText={age != null && age >= 60_000 ? formatAgo(age) : null}
              isSelf={myUserId != null && m.userId === myUserId}
              isSelected={isSelected}
              dimmed={!isSelected && (dimmedIds?.has(m.userId) ?? false)}
              etaS={etaByUser?.[m.userId]}
              statusText={statusByUser?.[m.userId]?.label ?? null}
              statusHelp={statusByUser?.[m.userId]?.help ?? false}
              vehicle={vehicles === true && showsVehicle(m)}
              still={still}
              onToggleFocus={onToggleFocus}
              onLongPressMember={onLongPressMember}
            />
          );
        })}
    </>
  );
}

// The pill has a fixed width on a crowded map: grow with large text, a bit.
const PILL_FONT_CAP = 1.2;

/** A name that fits the map pill: long full names go by their first word. */
export function mapName(name: string): string {
  const full = name.trim();
  return full.length <= 12 ? full : (full.split(/\s+/)[0] ?? full);
}

const MemberMarker = memo(function MemberMarker({
  m,
  state,
  isSelf,
  isSelected,
  dimmed,
  etaS,
  ageText,
  statusText,
  statusHelp,
  vehicle,
  still,
  onToggleFocus,
  onLongPressMember,
}: {
  vehicle: boolean;
  still: boolean;
  statusText: string | null;
  /** Help kinds (car trouble, lost) stand out. */
  statusHelp: boolean;
  m: MemberLive;
  /** "4 min ago" when the dot is old (offline, or frozen while online). */
  ageText: string | null;
  state: ReturnType<typeof presenceOf>;
  isSelf: boolean;
  isSelected: boolean;
  dimmed: boolean;
  etaS: number | undefined;
  onToggleFocus?: (userId: string) => void;
  onLongPressMember?: (userId: string) => void;
}) {
  const styles = useStyles();
  const faded = state === "offline" || state === "reconnecting" || ageText != null;
  const color = colorForUser(m.userId);
  const pos = m.pos!;
  const heading = pos.heading;
  const label = isSelf ? "You" : m.name;
  const shortLabel = isSelf ? "You" : mapName(m.name);
  // Drawn on their own road route when the fix is just GPS drift off it.
  const route = useRouteStore((s) => {
    const r = s.routes[m.userId];
    return r && r.source !== "straightline" ? r.coords : undefined;
  });
  const target = useMemo(
    () => placeOnRoute(pos.lat, pos.lng, pos.accuracy, route),
    [pos.lat, pos.lng, pos.accuracy, route],
  );
  const { lngLat, bearing } = useGlidingPosition(target, pos.atMs, route, heading, still);
  // Built once per real change: the ~30 fps glide only moves the marker,
  // React skips this subtree (same element) on every animation frame.
  const content = useMemo(
    () => (
      <Pressable
        style={[styles.wrap, faded ? styles.faded : dimmed && styles.dimmed]}
        disabled={!onToggleFocus && !onLongPressMember}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ selected: isSelected }}
        accessibilityHint="Tap to focus their route, long-press for more"
        testID={`marker-${m.userId}`}
        delayLongPress={350}
        onPress={onToggleFocus ? () => onToggleFocus(m.userId) : undefined}
        onLongPress={onLongPressMember ? () => onLongPressMember(m.userId) : undefined}
      >
        <View style={styles.dotArea}>
          {/* As a vehicle the map draws them; this stays the place to tap. */}
          {vehicle ? null : (
            <>
              {isSelf && <View style={styles.selfHalo} />}
              {/* Heading cone: a wedge riding the ring's edge, rotated
              with the device bearing, only while actually moving. */}
              {heading != null && state === "moving" && (
                <View style={[styles.cone, { transform: [{ rotate: `${Math.round(heading)}deg` }] }]}>
                  <View style={[styles.coneTip, { borderBottomColor: color }]} />
                </View>
              )}
              <View style={[styles.dot, { backgroundColor: color }, (isSelf || isSelected) && styles.dotEmphasis]}>
                <Face userId={m.userId} name={m.name} />
              </View>
            </>
          )}
        </View>
        <View style={[styles.pill, vehicle && styles.pillWithFace, vehicle && isSelected && styles.pillSelected]}>
          {vehicle && <BudFace userId={m.userId} name={m.name} size={PILL_FACE} />}
          <Text style={styles.name} numberOfLines={1} maxFontSizeMultiplier={PILL_FONT_CAP}>
            {shortLabel}
          </Text>
          {/* An old position's ETA is a guess: say how old it is instead
          (the list keeps both), which also leaves room for the name. */}
          {etaS != null && ageText == null && (
            <View style={[styles.eta, { backgroundColor: color }]}>
              <Text style={styles.etaText} maxFontSizeMultiplier={PILL_FONT_CAP}>{Math.max(1, Math.round(etaS / 60))} min</Text>
            </View>
          )}
          {ageText != null ? (
            <Text style={styles.offline} maxFontSizeMultiplier={PILL_FONT_CAP}>
              {ageText}
            </Text>
          ) : (
            faded && (
              <Text style={styles.offline} maxFontSizeMultiplier={PILL_FONT_CAP}>
                {state === "offline" ? "Offline" : "…"}
              </Text>
            )
          )}
        </View>
        {statusText != null && (
          <View style={[styles.status, statusHelp && styles.statusHelp]} testID={`marker-status-${m.userId}`}>
            <Text
              style={[styles.statusText, statusHelp && styles.statusHelpText]}
              numberOfLines={1}
              maxFontSizeMultiplier={PILL_FONT_CAP}
            >
              {statusText}
            </Text>
          </View>
        )}
      </Pressable>
    ),
    [styles, faded, dimmed, onToggleFocus, onLongPressMember, label, shortLabel, isSelected, m.userId, m.name, isSelf, heading, state, color, etaS, ageText, statusText, statusHelp, vehicle],
  );
  return (
    <>
      {vehicle && (
        <Vehicle
          id={m.userId}
          image={vehicleImage(m.userId, m.go === "two" ? "two" : "car")}
          lngLat={lngLat}
          bearing={Math.round(bearing)}
          faded={faded || dimmed}
        />
      )}
      <Marker id={m.userId} lngLat={lngLat} anchor="center">
        {/* Pressable (not Marker onPress) so a face takes long-press too. */}
        {content}
      </Marker>
    </>
  );
});

const useStyles = makeStyles((colors) => ({
  wrap: { alignItems: "center", width: 150 },
  faded: { opacity: 0.5 },
  dimmed: { opacity: 0.6 },
  dotArea: { width: DOT + 16, height: DOT + 16, alignItems: "center", justifyContent: "center" },
  // Self: soft accent halo (Maps blue-dot language) behind the face.
  selfHalo: {
    position: "absolute",
    width: DOT + 16,
    height: DOT + 16,
    borderRadius: (DOT + 16) / 2,
    backgroundColor: colors.accentWash,
  },
  cone: { position: "absolute", width: DOT + 14, height: DOT + 14, alignItems: "center" },
  coneTip: {
    width: 0,
    height: 0,
    borderLeftWidth: 7,
    borderRightWidth: 7,
    borderBottomWidth: 10,
    borderLeftColor: "transparent",
    borderRightColor: "transparent",
  },
  dot: {
    width: DOT,
    height: DOT,
    borderRadius: DOT / 2,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: colors.text,
    elevation: 4,
  },
  dotEmphasis: { borderWidth: 3 },
  // Rounded name pill: our own callout, softer than Uber's square box.
  pill: {
    marginTop: -2,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: colors.floating,
    borderRadius: 999,
    paddingLeft: 9,
    paddingRight: 4,
    paddingVertical: 3,
    maxWidth: 150,
    elevation: 3,
  },
  pillWithFace: { paddingLeft: 3 },
  pillSelected: { borderWidth: 2, borderColor: colors.text },
  name: {
    color: colors.text,
    fontSize: 12,
    fontFamily: fontFamily.semiBold,
    flexShrink: 1,
    paddingRight: 5,
  },
  eta: { borderRadius: 999, paddingHorizontal: 6, paddingVertical: 1 },
  etaText: { color: onHue.label, fontSize: 11, fontFamily: fontFamily.bold, fontVariant: ["tabular-nums"] },
  status: {
    marginTop: 3,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.floating,
    paddingHorizontal: 7,
    paddingVertical: 1,
    maxWidth: 150,
  },
  statusHelp: { backgroundColor: colors.warning, borderColor: colors.warning },
  statusText: { color: colors.text, fontSize: 11, fontFamily: fontFamily.semiBold },
  statusHelpText: { color: colors.onWarning },
  offline: { color: colors.textDim, fontSize: 11, fontFamily: fontFamily.medium, paddingRight: 5 },
}));
