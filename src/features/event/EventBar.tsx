import { Pressable, Text, View } from "react-native";

import { radius } from "@/constants/theme";
import { fontFamily } from "@/constants/fonts";
import { makeStyles } from "@/theme";

import { stopCountLabel, stopTime, type EventState } from "./itinerary";

// Event rooms (E1): where the group is heading now and what's next. Tap for
// the itinerary; the host or a co-host also gets Next stop.
export function EventBar({
  top,
  event,
  canManage,
  planLabel,
  onOpen,
  onNext,
  onPause,
}: {
  top: number;
  event: EventState;
  canManage: boolean;
  /** "Leave by 7:10 for 7:30" (schedule.ts), shown instead of "Next: …". */
  planLabel?: string | null;
  onOpen: () => void;
  onNext: () => void;
  /** Offered while waiting at a stop: pause sharing until we move on. */
  onPause?: (() => void) | null;
}) {
  const styles = useStyles();
  const cur = event.current;
  if (!cur) return null;
  const sub = planLabel
    ? planLabel
    : event.next
    ? `Next: ${event.next.label}${event.next.atMs != null ? ` · ${stopTime(event.next.atMs)}` : ""}`
    : canManage
      ? "Last stop · add more from the itinerary"
      : "Last stop";
  return (
    <View style={[styles.bar, { top }]} testID="event-bar">
      <Pressable
        style={styles.textCol}
        accessibilityRole="button"
        accessibilityLabel={`${stopCountLabel(event)}, ${cur.label}. ${sub}. Open the itinerary`}
        testID="event-open"
        onPress={onOpen}
      >
        <Text style={styles.kicker} numberOfLines={1}>
          {stopCountLabel(event)}
          {cur.atMs != null ? ` · ${stopTime(cur.atMs)}` : ""}
        </Text>
        <Text style={styles.title} numberOfLines={1}>
          {cur.label}
        </Text>
        <Text style={styles.sub} numberOfLines={1}>
          {sub}
        </Text>
      </Pressable>
      {onPause && (
        <Pressable
          style={styles.ghostBtn}
          accessibilityRole="button"
          accessibilityLabel="Pause sharing until the group moves on"
          testID="event-pause"
          onPress={onPause}
        >
          <Text style={styles.ghostBtnText}>Pause</Text>
        </Pressable>
      )}
      {canManage && event.next && (
        <Pressable
          style={styles.btn}
          accessibilityRole="button"
          accessibilityLabel={`Next stop: ${event.next.label}`}
          testID="event-next"
          onPress={onNext}
        >
          <Text style={styles.btnText}>Next stop</Text>
        </Pressable>
      )}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  bar: {
    position: "absolute",
    alignSelf: "center",
    width: "92%",
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: colors.floating,
    borderRadius: radius.lg,
    paddingHorizontal: 14,
    paddingVertical: 8,
    elevation: 3,
  },
  textCol: { flex: 1 },
  kicker: { color: colors.textDim, fontFamily: fontFamily.semiBold, fontSize: 11 },
  title: { color: colors.text, fontFamily: fontFamily.bold, fontSize: 15 },
  sub: { color: colors.textDim, fontFamily: fontFamily.medium, fontSize: 12 },
  btn: {
    borderRadius: radius.full,
    backgroundColor: colors.primary,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  btnText: { color: colors.onPrimary, fontFamily: fontFamily.semiBold, fontSize: 13 },
  ghostBtn: {
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  ghostBtnText: { color: colors.text, fontFamily: fontFamily.semiBold, fontSize: 13 },
}));
