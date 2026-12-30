import { DateTimePicker } from "@expo/ui/community/datetime-picker";
import { useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Animated, { SlideInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { PressScale } from "@/components/PressScale";
import { AppSymbol, icons } from "@/components/Symbol";
import { Button } from "@/components/ui";
import { fontFamily } from "@/constants/fonts";
import { radius, space } from "@/constants/theme";
import {
  clockOf,
  dayStart,
  firstPlanTime,
  LEAD_CHOICES,
  MAX_AHEAD_MS,
  nextDays,
  planTimeError,
  timeOn,
  uses24h,
  whenLabel,
} from "@/lib/planned";
import { makeStyles, useColors, useScheme, useTypeScale } from "@/theme";

import { Wheel, WHEEL_ROW } from "./Wheel";

const MINUTES = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, "0"));
const HOURS_24 = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
const HOURS_12 = Array.from({ length: 12 }, (_, i) => String(i === 0 ? 12 : i));

export interface WhenSheetProps {
  open: boolean;
  title: string;
  /** Where the wheel starts; null = an hour from now. */
  atMs: number | null;
  onSet: (atMs: number, leadMin: number) => void;
  onClose: () => void;
  /** Minutes before to be reminded. Leave out where there's no reminder. */
  leadMin?: number;
  /** Shows "Leave now instead". */
  onNow?: () => void;
  testID?: string;
}

/**
 * The one way to pick a day and time: the next days as buttons, a calendar
 * for anything later, and a wheel for the time. Nothing changes until "Set
 * time", so opening it to look is free.
 */
export function WhenSheet(props: WhenSheetProps) {
  return (
    <Modal
      visible={props.open}
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType="fade"
      onRequestClose={props.onClose}
    >
      {/* Unmounts with the modal, so every open starts from atMs again. */}
      <Body {...props} />
    </Modal>
  );
}

function Body({ title, atMs, onSet, onClose, leadMin, onNow, testID = "when" }: WhenSheetProps) {
  const styles = useStyles();
  const colors = useColors();
  const ts = useTypeScale();
  const scheme = useScheme();
  const insets = useSafeAreaInsets();
  // "Now" stays put while the sheet is open; Set time checks the real one.
  const [nowMs] = useState(() => Date.now());
  const [days] = useState(() => nextDays(nowMs, 4));
  const [h24] = useState(uses24h);
  const [initial] = useState(() => firstPlanTime(atMs, nowMs));
  const [day, setDay] = useState(() => dayStart(initial));
  const [clock, setClock] = useState(() => clockOf(initial));
  const [lead, setLead] = useState(leadMin ?? 0);
  const [calendar, setCalendar] = useState(false);
  const [late, setLate] = useState<string | null>(null);

  const at = timeOn(day, clock.hour, clock.minute);
  const error = late ?? planTimeError(at, nowMs);
  const further = !days.some((d) => d.dayMs === day);

  const pickDay = (ms: number) => {
    setLate(null);
    setDay(ms);
  };
  const set = () => {
    // The sheet may have been open for a while.
    const problem = planTimeError(at, Date.now());
    if (problem) setLate(problem);
    else onSet(at, lead);
  };

  return (
    <View style={styles.fill}>
      <Pressable
        style={[StyleSheet.absoluteFill, styles.scrim]}
        accessibilityRole="button"
        accessibilityLabel="Close"
        testID={`${testID}-scrim`}
        onPress={onClose}
      />
      <Animated.View
        entering={SlideInDown.duration(260)}
        style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, space.md) + space.sm }]}
        accessibilityViewIsModal
        testID={`${testID}-sheet`}
      >
        <ScrollView bounces={false} showsVerticalScrollIndicator={false} nestedScrollEnabled>
          <Text style={ts.sheetTitle} accessibilityRole="header">
            {title}
          </Text>
          <Text
            style={[ts.rowSub, styles.summary, error ? styles.error : null]}
            accessibilityLiveRegion="polite"
            testID={`${testID}-summary`}
          >
            {error ?? whenLabel(at, nowMs)}
          </Text>

          <View style={styles.days}>
            {days.map((d) => (
              <DayButton
                key={d.dayMs}
                top={d.top}
                bottom={d.bottom}
                label={d.label}
                selected={d.dayMs === day}
                testID={`${testID}-day-${d.dayMs}`}
                onPress={() => pickDay(d.dayMs)}
              />
            ))}
            <PressScale
              style={[styles.day, further && styles.dayOn]}
              accessibilityRole="button"
              accessibilityLabel="Pick another date"
              accessibilityState={{ selected: further }}
              testID={`${testID}-calendar`}
              onPress={() => setCalendar(true)}
            >
              {further ? (
                <DayText {...splitDay(day)} selected />
              ) : (
                <AppSymbol name={icons.calendar} fallback={icons.calendar.fallback} size={22} tintColor={colors.text} />
              )}
            </PressScale>
          </View>

          <View style={styles.wheels}>
            <View style={styles.band} pointerEvents="none" />
            <Wheel
              label="Hour"
              testID={`${testID}-hour`}
              items={h24 ? HOURS_24 : HOURS_12}
              index={h24 ? clock.hour : clock.hour % 12}
              onIndex={(i) => {
                setLate(null);
                setClock((c) => ({ ...c, hour: h24 ? i : i + (c.hour >= 12 ? 12 : 0) }));
              }}
            />
            <Wheel
              label="Minutes"
              testID={`${testID}-minute`}
              items={MINUTES}
              index={clock.minute / 5}
              onIndex={(i) => {
                setLate(null);
                setClock((c) => ({ ...c, minute: i * 5 }));
              }}
            />
            {!h24 && (
              <Wheel
                label="AM or PM"
                testID={`${testID}-ampm`}
                items={["AM", "PM"]}
                index={clock.hour >= 12 ? 1 : 0}
                onIndex={(i) => {
                  setLate(null);
                  setClock((c) => ({ ...c, hour: (c.hour % 12) + i * 12 }));
                }}
              />
            )}
          </View>

          {leadMin != null && (
            <View style={styles.remind}>
              <Text style={ts.rowTitle}>Remind me</Text>
              <View style={styles.leads} accessibilityRole="radiogroup">
                {LEAD_CHOICES.map((c) => (
                  <PressScale
                    key={c.min}
                    style={[styles.lead, c.min === lead && styles.dayOn]}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: c.min === lead }}
                    accessibilityLabel={c.a11y}
                    testID={`${testID}-lead-${c.min}`}
                    onPress={() => setLead(c.min)}
                  >
                    <Text style={[styles.leadText, c.min === lead && styles.textOn]} numberOfLines={1}>
                      {c.label}
                    </Text>
                  </PressScale>
                ))}
              </View>
            </View>
          )}

          <Button label="Set time" disabled={error != null} testID={`${testID}-set`} onPress={set} />
          {onNow && <Button label="Leave now instead" variant="ghost" testID={`${testID}-now`} onPress={onNow} />}
        </ScrollView>
      </Animated.View>

      {calendar && (
        <DateTimePicker
          mode="date"
          value={new Date(day)}
          minimumDate={new Date(days[0].dayMs)}
          maximumDate={new Date(nowMs + MAX_AHEAD_MS)}
          themeVariant={scheme}
          accentColor={colors.accent}
          onValueChange={(_, d) => {
            setCalendar(false);
            pickDay(dayStart(d.getTime()));
          }}
          onDismiss={() => setCalendar(false)}
        />
      )}
    </View>
  );
}

function splitDay(dayMs: number) {
  const d = new Date(dayMs);
  return { top: d.toLocaleDateString([], { month: "short" }), bottom: String(d.getDate()) };
}

function DayText({ top, bottom, selected }: { top: string; bottom: string; selected: boolean }) {
  const styles = useStyles();
  return (
    <>
      <Text style={[styles.dayTop, selected && styles.textOn]} numberOfLines={1} maxFontSizeMultiplier={1.2}>
        {top}
      </Text>
      <Text style={[styles.dayNum, selected && styles.textOn]} maxFontSizeMultiplier={1.2}>
        {bottom}
      </Text>
    </>
  );
}

function DayButton({
  top,
  bottom,
  label,
  selected,
  testID,
  onPress,
}: {
  top: string;
  bottom: string;
  label: string;
  selected: boolean;
  testID: string;
  onPress: () => void;
}) {
  const styles = useStyles();
  return (
    <PressScale
      style={[styles.day, selected && styles.dayOn]}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      testID={testID}
      onPress={onPress}
    >
      <DayText top={top} bottom={bottom} selected={selected} />
    </PressScale>
  );
}

const useStyles = makeStyles((colors) => ({
  fill: { flex: 1, justifyContent: "flex-end" },
  scrim: { backgroundColor: colors.shade },
  sheet: {
    maxHeight: "92%",
    backgroundColor: colors.surface,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: space.md,
    paddingTop: space.lg,
  },
  summary: { marginTop: space.xs, marginBottom: space.md },
  error: { color: colors.dangerText },
  days: { flexDirection: "row", gap: space.sm },
  day: {
    flex: 1,
    height: 58,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surfaceAlt,
  },
  dayOn: { backgroundColor: colors.primary },
  dayTop: { color: colors.text, fontSize: 12, fontFamily: fontFamily.medium },
  dayNum: { color: colors.text, fontSize: 18, fontFamily: fontFamily.semiBold, fontVariant: ["tabular-nums"] },
  textOn: { color: colors.onPrimary },
  wheels: { flexDirection: "row", marginVertical: space.md },
  band: {
    position: "absolute",
    left: 0,
    right: 0,
    top: WHEEL_ROW,
    height: WHEEL_ROW,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceAlt,
  },
  remind: { gap: space.sm, marginBottom: space.md },
  leads: { flexDirection: "row", gap: space.sm },
  lead: {
    flex: 1,
    height: 44,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surfaceAlt,
  },
  leadText: { color: colors.text, fontSize: 14, fontFamily: fontFamily.semiBold },
}));
