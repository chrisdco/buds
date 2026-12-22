import { useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  Pressable,
  Text,
  TextInput,
  View,
  type TextInputProps,
  type TextInputInstance,
  type ViewStyle,
} from "react-native";
import Animated, { cubicBezier } from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";

import { Pair } from "@/components/Pair";
import { radius, space } from "@/constants/theme";
import { fontFamily } from "@/constants/fonts";
import { makeStyles, useColors } from "@/theme";

// Shared near-imperceptible press transition (expo-animation skill recipe):
// 3% scale over 120ms. cubicBezier is required — Reanimated 4 rejects raw
// 'cubic-bezier(...)' strings at runtime. The cast bridges a typing gap:
// RN's StyleSheet types don't know Reanimated's easing object.
const pressTransition = {
  transform: [{ scale: 1 }],
  transitionProperty: "transform",
  transitionDuration: "120ms",
  transitionTimingFunction: cubicBezier(0.23, 1, 0.32, 1) as unknown as string,
};

export function Screen({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const styles = useStyles();
  return (
    <SafeAreaView style={[styles.screen, style]} edges={["top", "bottom", "left", "right"]}>
      {children}
    </SafeAreaView>
  );
}

export function Title({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return <Text style={styles.title}>{children}</Text>;
}

export function Label({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return <Text style={styles.label}>{children}</Text>;
}

export function ErrorText({ children }: { children: ReactNode }) {
  const styles = useStyles();
  if (!children) return null;
  return <Text style={styles.error}>{children}</Text>;
}

export function TextField({
  inputRef,
  ...props
}: TextInputProps & { inputRef?: React.Ref<TextInputInstance> }) {
  const styles = useStyles();
  const colors = useColors();
  const [focused, setFocused] = useState(false);
  return (
    <TextInput
      ref={inputRef}
      placeholderTextColor={colors.textDim}
      onFocus={(e) => {
        setFocused(true);
        props.onFocus?.(e);
      }}
      onBlur={(e) => {
        setFocused(false);
        props.onBlur?.(e);
      }}
      {...props}
      style={[styles.input, focused && styles.inputFocused, props.style]}
    />
  );
}

interface ButtonProps {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
  variant?: "primary" | "ghost" | "danger";
  /** Compact density for decks/sheets with several actions. */
  size?: "default" | "compact";
  /** Screen-reader label; defaults to the visible label. */
  a11yLabel?: string;
  /** Stable selector for the e2e tests (zero runtime cost). */
  testID?: string;
}

export function Button({
  label,
  onPress,
  disabled,
  busy,
  variant = "primary",
  size = "default",
  a11yLabel,
  testID,
}: ButtonProps) {
  const styles = useStyles();
  const colors = useColors();
  const base =
    variant === "primary"
      ? styles.btnPrimary
      : variant === "danger"
        ? styles.btnDanger
        : styles.btnGhost;
  // Near-imperceptible press feedback (expo-animation skill recipe):
  // 3% scale over 120ms via Reanimated CSS transition — no gesture, no
  // shared value. setState fires twice per press, never per frame. The
  // visuals live on the inner Animated.View so the scale carries the
  // background with the label (what makes it read as physical); the outer
  // Pressable owns layout, hit area, and disabled opacity.
  const [pressed, setPressed] = useState(false);
  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      hitSlop={12}
      pressRetentionOffset={16}
      disabled={disabled || busy}
      accessibilityRole="button"
      accessibilityLabel={a11yLabel ?? label}
      accessibilityState={{ disabled: disabled || busy, busy: !!busy }}
      testID={testID}
      style={[styles.btnOuter, size === "compact" && styles.btnOuterCompact, (disabled || busy) && styles.btnDisabled, pressed && styles.btnPressed]}
    >
      <Animated.View
        style={[
          styles.btn,
          base,
          size === "compact" && styles.btnCompact,
          pressed && styles.btnScalePressed,
        ]}
      >
        {busy ? (
          <ActivityIndicator color={variant === "primary" ? colors.onPrimary : colors.text} />
        ) : (
          <Text
            style={[
              styles.btnText,
              size === "compact" && styles.btnTextCompact,
              variant === "primary" && styles.btnTextPrimary,
              variant === "danger" && styles.btnTextDanger,
              variant === "ghost" && styles.btnTextGhost,
            ]}
          >
            {label}
          </Text>
        )}
      </Animated.View>
    </Pressable>
  );
}

export function Chip({
  label,
  selected,
  onPress,
  a11yLabel,
  testID,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  /** Screen-reader label; defaults to the visible label. */
  a11yLabel?: string;
  /** Stable selector for the e2e tests (zero runtime cost). */
  testID?: string;
}) {
  const styles = useStyles();
  // Same near-imperceptible press scale as Button (tens of presses/day
  // tier). Selected state is a color change, kept — reduced motion drops
  // the scale but never the selection signal.
  const [pressed, setPressed] = useState(false);
  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      hitSlop={8}
      pressRetentionOffset={12}
      accessibilityRole="button"
      accessibilityLabel={a11yLabel ?? label}
      accessibilityState={{ selected }}
      testID={testID}
      style={styles.chipOuter}
    >
      <Animated.View style={[styles.chip, selected && styles.chipSelected, pressed && styles.chipPressed]}>
        <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{label}</Text>
      </Animated.View>
    </Pressable>
  );
}

/**
 * Segmented choice (2-4 options): a filled track with the selected
 * option in the CTA polarity, like Chip's selected state. One row, equal
 * widths, every option always visible (no menu to open).
 */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  compact,
  testID,
}: {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  /** Sits inside a row of a card, instead of filling the page. */
  compact?: boolean;
  /** Each option gets `${testID}-${value}`. */
  testID?: string;
}) {
  const styles = useStyles();
  return (
    <View style={[styles.segTrack, compact && styles.segTrackCompact]} accessibilityRole="radiogroup">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            style={({ pressed }) => [styles.seg, compact && styles.segCompact, on && styles.segOn, pressed && !on && styles.btnPressed]}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            accessibilityLabel={o.label}
            testID={testID ? `${testID}-${o.value}` : undefined}
            hitSlop={compact ? 8 : 4}
            onPress={() => onChange(o.value)}
          >
            <Text style={[styles.segText, on && styles.segTextOn]} numberOfLines={1}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Row({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const styles = useStyles();
  return <View style={[styles.row, style]}>{children}</View>;
}

// Shared honest-loading block (law 8): centered spinner + optional label,
// no positioning opinions — callers wrap it in their Screen/overlay. One
// copy instead of the four that grew across _layout/invite/room/join.
export function LoadingView({
  label,
  testID,
  plain,
}: {
  label?: string;
  testID?: string;
  /** Just the spinner: app start, before settings are read. */
  plain?: boolean;
}) {
  const styles = useStyles();
  const colors = useColors();
  const spinner = <ActivityIndicator size="large" color={colors.textDim} />;
  return (
    <View style={styles.loadingView} accessibilityState={{ busy: true }} testID={testID}>
      {plain ? spinner : <Pair pose="moving" size={44} fallback={spinner} />}
      {label ? <Text style={styles.loadingViewText}>{label}</Text> : null}
    </View>
  );
}

const useStyles = makeStyles((colors, ts) => ({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
    paddingHorizontal: 20,
  },
  title: { ...ts.display, marginBottom: space.xs },
  label: {
    color: colors.textDim,
    fontSize: 13,
    fontFamily: fontFamily.semiBold,
    textTransform: "uppercase",
    letterSpacing: 0.6,
    marginTop: space.md + 2,
    marginBottom: space.sm,
  },
  error: {
    color: colors.dangerText,
    fontSize: 14,
    fontFamily: fontFamily.regular,
    marginTop: 10,
  },
  input: {
    backgroundColor: colors.surface,
    // Transparent until focus so the field doesn't shift when it lights up.
    borderColor: "transparent",
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: colors.text,
    fontSize: 16,
    fontFamily: fontFamily.regular,
  },
  // White focus outline (Uber's active field); blue stays information-only.
  inputFocused: {
    borderColor: colors.text,
  },
  // Uber CTA: a tall rounded rectangle (not a stadium pill), 56dp.
  btn: {
    borderRadius: radius.md,
    minHeight: 52,
    paddingVertical: 14,
    // Content-sized buttons (alignItems: flex-start parents) hug their label
    // without this; full-width ones don't notice it.
    paddingHorizontal: space.md,
    alignItems: "center",
    justifyContent: "center",
    ...pressTransition,
  },
  btnOuter: {
    marginTop: 12,
  },
  btnOuterCompact: { marginTop: 8 },
  btnScalePressed: { transform: [{ scale: 0.97 }] },
  // Uber polarity flip for dark mode: primary CTA is white ink on canvas.
  btnPrimary: { backgroundColor: colors.primary },
  btnDanger: { backgroundColor: colors.danger },
  btnGhost: { backgroundColor: colors.surfaceAlt },
  btnDisabled: { opacity: 0.5 },
  btnPressed: { opacity: 0.85 },
  btnCompact: { paddingVertical: 10, minHeight: 44 },
  btnTextCompact: { fontSize: 14 },
  // Primary labels flip with the CTA (black on white, white on black);
  // danger labels stay white on red; ghost labels are plain text.
  btnText: { fontSize: 16, fontFamily: fontFamily.semiBold },
  btnTextPrimary: { color: colors.onPrimary },
  btnTextDanger: { color: colors.onStatus },
  btnTextGhost: { color: colors.text },
  chip: {
    borderRadius: radius.full,
    backgroundColor: colors.surfaceAlt,
    paddingHorizontal: 14,
    paddingVertical: 8,
    ...pressTransition,
  },
  chipOuter: { marginRight: 8, marginBottom: 8 },
  chipPressed: { transform: [{ scale: 0.97 }] },
  chipSelected: { backgroundColor: colors.primary },
  chipText: { color: colors.textDim, fontSize: 14, fontFamily: fontFamily.semiBold },
  chipTextSelected: { color: colors.onPrimary },
  segTrack: {
    flexDirection: "row",
    backgroundColor: colors.surface,
    borderRadius: radius.full,
    padding: 4,
    gap: 4,
  },
  seg: {
    flex: 1,
    minHeight: 40,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: space.sm,
  },
  segTrackCompact: { backgroundColor: colors.surfaceAlt, padding: 3, gap: 0 },
  segCompact: { flex: 0, minHeight: 32, minWidth: 48 },
  segOn: { backgroundColor: colors.primary },
  segText: { color: colors.textDim, fontSize: 14, fontFamily: fontFamily.semiBold },
  segTextOn: { color: colors.onPrimary },
  row: { flexDirection: "row", alignItems: "center" },
  loadingView: { flex: 1, alignItems: "center", justifyContent: "center" },
  loadingViewText: {
    color: colors.textDim,
    fontSize: 14,
    fontFamily: fontFamily.regular,
    marginTop: space.sm + 4,
  },
}));
