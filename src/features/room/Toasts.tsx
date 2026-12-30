import { useCallback, useEffect } from "react";
import { Pressable, Text, View } from "react-native";
import Animated, { Easing, FadeInDown, FadeInUp, FadeOutDown, FadeOutUp, LinearTransition } from "react-native-reanimated";

import { radius } from "@/constants/theme";
import { fontFamily } from "@/constants/fonts";
import { SwipeUpDismiss } from "@/features/room/SwipeUpDismiss";
import { useUiStore, type ToastItem } from "@/stores/uiStore";
import { makeStyles } from "@/theme";

const TOAST_TTL_MS = 6_000;

// Toast motion (expo-animation skill recipe): they hang from the
// top, so they drop in from above over 300ms and leave the same way ~20%
// faster; the rest slide up into the gap. Builders live at module scope — inline
// chains rebuild on every render. Uninvited UI stays quick and quiet.
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const TOAST_ENTER = FadeInUp.duration(300).easing(EASE_OUT);
const TOAST_EXIT = FadeOutUp.duration(250).easing(EASE_OUT);
const RISE_ENTER = FadeInDown.duration(300).easing(EASE_OUT);
const RISE_EXIT = FadeOutDown.duration(250).easing(EASE_OUT);
const TOAST_MOVE = LinearTransition.duration(200).easing(EASE_OUT);

/** Hangs from the top, or rises from the bottom where the top has the search box. */
export function Toasts({ topOffset, bottomOffset }: { topOffset?: number; bottomOffset?: number }) {
  const rise = bottomOffset != null;
  const styles = useStyles();
  const toasts = useUiStore((s) => s.toasts);
  const dismissToast = useUiStore((s) => s.dismissToast);

  useEffect(() => {
    if (toasts.length === 0) return;
    const timer = setInterval(() => {
      const cutoff = Date.now() - TOAST_TTL_MS;
      for (const t of useUiStore.getState().toasts) {
        if (t.atMs < cutoff) dismissToast(t.key);
      }
    }, 1_000);
    return () => clearInterval(timer);
  }, [toasts.length, dismissToast]);

  // Cap the stack so rapid event bursts can't cover the search pill / SOS
  // banner: newest three win, older ones are dropped (store keeps TTL).
  const visible = toasts.slice(-3);
  return (
    // A plain column, so each toast sits below the last at any text size.
    // Always mounted: removing it with the last toast would skip its exit.
    <View style={[styles.stack, rise ? { bottom: bottomOffset } : { top: topOffset }]} pointerEvents="box-none">
      {visible.map((t) => (
        <Animated.View
          key={t.key}
          entering={rise ? RISE_ENTER : TOAST_ENTER}
          exiting={rise ? RISE_EXIT : TOAST_EXIT}
          layout={TOAST_MOVE}
          // Toasts announce themselves (native-ui Behavior): the container
          // is the live region, the nested Pressable stays the dismissal
          // control. Note: no `accessible` here — grouping would fold the
          // dismiss button into one element and hide it from screen readers.
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          style={styles.slot}
        >
          <Toast toast={t} rise={rise} />
        </Animated.View>
      ))}
    </View>
  );
}

function Toast({ toast: t, rise }: { toast: ToastItem; rise: boolean }) {
  const styles = useStyles();
  const dismissToast = useUiStore((s) => s.dismissToast);
  const dismiss = useCallback(() => dismissToast(t.key), [dismissToast, t.key]);
  return (
    <SwipeUpDismiss onDismiss={dismiss} down={rise} style={[styles.toast, t.severity === "warn" && styles.warn]}>
      <Pressable onPress={dismiss} accessibilityRole="button" accessibilityHint="Dismisses this notification">
        <Text style={styles.title} numberOfLines={1}>
          {t.title}
        </Text>
        {t.body ? (
          <Text style={styles.body} numberOfLines={1}>
            {t.body}
          </Text>
        ) : null}
      </Pressable>
    </SwipeUpDismiss>
  );
}

const useStyles = makeStyles((colors) => ({
  stack: { position: "absolute", left: 0, right: 0, alignItems: "center", gap: 6 },
  slot: { maxWidth: "86%" },
  toast: {
    backgroundColor: colors.scrim,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.full,
    paddingHorizontal: 14,
    paddingVertical: 8,
    alignItems: "center",
  },
  warn: { borderColor: colors.warning },
  title: { color: colors.text, fontFamily: fontFamily.bold, fontSize: 13 },
  body: { color: colors.textDim, fontSize: 12, fontFamily: fontFamily.regular, marginTop: 1 },
}));
