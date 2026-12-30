import { Text, View } from "react-native";

import { PressScale } from "@/components/PressScale";
import { AppSymbol, icons } from "@/components/Symbol";
import { Button } from "@/components/ui";

import { useRoomScreenStyles } from "@/features/room/roomScreenStyles";
import { TalkButton } from "@/features/talk/TalkButton";
import type { AdjustDraft } from "@/features/room/useDestinationPicker";
import { useTalkStore } from "@/stores/talkStore";
import { useColors } from "@/theme";

// Map chrome, kept to Uber's minimum: a back circle top-left, the adjust-pin
// card only while picking a spot, and two floating buttons (recenter, SOS).
// Everything else — title, invite, settings, destination, the CTA — lives in
// the sheet. Presentational only; actions arrive as callbacks.

export function BackCircle({ top, onPress }: { top: number; onPress: () => void }) {
  const styles = useRoomScreenStyles();
  const colors = useColors();
  return (
    <PressScale
      style={[styles.backCircle, { top }]}
      accessibilityRole="button"
      accessibilityLabel="Leave trip"
      accessibilityHint="Asks before leaving and returning home"
      testID="room-leave"
      hitSlop={6}
      onPress={onPress}
    >
      <AppSymbol name={icons.back} fallback={icons.back.fallback} size={24} tintColor={colors.text} />
    </PressScale>
  );
}

/**
 * Adjust-pin mode: the card names the pick and confirms it; the pin is drawn
 * with its tip on the exact map center (what getCenter() reports), so the
 * saved coordinate is always the one under the pin.
 */
export function AdjustPin({
  top,
  adjust,
  onCancel,
  onConfirm,
  onRegroup,
  confirmLabel = "Set destination",
}: {
  top: number;
  adjust: AdjustDraft;
  onCancel: () => void;
  onConfirm: () => void;
  /** Host or Convoy leader: make this pin a regroup stop instead. */
  onRegroup?: (() => void) | null;
  /** "Set destination" unless the pick means something else (event stops). */
  confirmLabel?: string;
}) {
  const styles = useRoomScreenStyles();
  const colors = useColors();
  return (
    <>
      <View style={[styles.adjustCard, { top }]}>
        <Text style={styles.adjustLabel} numberOfLines={1}>
          {adjust.label}
        </Text>
        <Text style={styles.adjustHint} numberOfLines={1}>
          {adjust.address ?? "Drag the map to fine-tune the pin"}
        </Text>
        <View style={styles.adjustRow}>
          <View style={styles.adjustBtn}>
            <Button label="Cancel" variant="ghost" size="compact" testID="adjust-cancel" onPress={onCancel} />
          </View>
          {onRegroup && (
            <View style={styles.adjustBtn}>
              <Button label="Regroup here" variant="ghost" size="compact" testID="adjust-regroup" onPress={onRegroup} />
            </View>
          )}
          <View style={styles.adjustBtn}>
            <Button label={confirmLabel} size="compact" testID="adjust-confirm" onPress={onConfirm} />
          </View>
        </View>
      </View>
      <View style={styles.adjustPin} pointerEvents="none">
        <View style={[styles.pinCircle, { backgroundColor: colors.accent }]}>
          <Text style={styles.pinGlyph}>{"⚑︎"}</Text>
        </View>
        <View style={[styles.pinTip, { borderTopColor: colors.accent }]} />
      </View>
    </>
  );
}

export function RoomFabs(props: {
  bottom: number;
  autoCamera: boolean;
  onRecenter: () => void;
  /** Null hides the SOS button (spectators just watch). */
  sos: { active: boolean; onPress: () => void } | null;
  /** Quick status (travelers): label of my active one, or null for none. */
  status?: { label: string | null; onPress: () => void } | null;
  /** Hold to talk: only with someone there to hear it. */
  talk?: boolean;
  /**
   * How many buttons fit. Status and SOS always stay; re-center goes first,
   * then talk, but never in mid-sentence.
   */
  slots?: number;
}) {
  const styles = useRoomScreenStyles();
  const colors = useColors();
  const speaking = useTalkStore((s) => s.me.phase !== "idle");
  const spare = (props.slots ?? 4) - (props.status ? 1 : 0) - (props.sos ? 1 : 0);
  const talk = props.talk === true && (speaking || spare >= 1);
  const recenter = spare >= (talk ? 2 : 1);
  return (
    <View style={[styles.fabColumn, { bottom: props.bottom }]} pointerEvents="box-none">
      {recenter && (
        <PressScale
          style={styles.fab}
          accessibilityRole="button"
          accessibilityLabel="Re-center map on the group"
          accessibilityState={{ selected: props.autoCamera }}
          testID="room-recenter"
          onPress={props.onRecenter}
        >
          <AppSymbol
            name={icons.recenter}
            fallback={icons.recenter.fallback}
            size={22}
            tintColor={props.autoCamera ? colors.accentText : colors.text}
          />
        </PressScale>
      )}
      {talk && <TalkButton />}
      {/* Quick status: calm, beside SOS but never confused with it. */}
      {props.status && (
        <PressScale
          style={[
            styles.fab,
            styles.fabWide,
            props.status!.label != null && styles.fabStatusActive
          ]}
          accessibilityRole="button"
          accessibilityLabel={
            props.status.label ? `Your status: ${props.status.label}. Change or clear it` : "Tell the group your status"
          }
          testID="room-status"
          onPress={props.status.onPress}
        >
          <Text style={styles.fabText} numberOfLines={1}>
            {props.status.label ?? "Status"}
          </Text>
        </PressScale>
      )}
      {/* Explicit panic action (#45): travelers only, confirm-gated send,
      frictionless cancel. */}
      {props.sos && (
        <PressScale
          style={[styles.fab, props.sos!.active && styles.fabSosActive]}
          accessibilityRole="button"
          accessibilityLabel={props.sos.active ? "Cancel your SOS alert" : "Send SOS alert to the group"}
          accessibilityHint={props.sos.active ? "Clears the alert for everyone" : "Asks for confirm first"}
          testID="room-sos"
          onPress={props.sos.onPress}
        >
          <AppSymbol
            name={icons.warning}
            fallback={icons.warning.fallback}
            size={22}
            tintColor={props.sos.active ? colors.onStatus : colors.dangerText}
          />
        </PressScale>
      )}
    </View>
  );
}
