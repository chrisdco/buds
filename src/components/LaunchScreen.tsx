import * as SplashScreen from "expo-splash-screen";
import { useEffect, useState } from "react";
import { Appearance, Image, StyleSheet } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

import { palettes, type Scheme } from "@/constants/theme";

// The hand-over from the launch screen to the app. The system draws the
// launch screen (app.json, expo-splash-screen) and can only cross-fade it,
// which ghosts the wordmark over Home. So this draws the same picture on
// top of the ready app, the system's copy goes away unseen, and then the
// wordmark leaves first and the page behind it opens. About a third of a
// second: you see it on every start.

// The launch screen follows the phone, not the in-app theme, so match what
// the system drew. Read here, before the saved theme is applied.
const OPENED_IN: Scheme = Appearance.getColorScheme() === "dark" ? "dark" : "light";
const WORDMARK = {
  light: require("../../assets/images/splash-icon-light.png"),
  dark: require("../../assets/images/splash-icon-dark.png"),
};
/** app.json `imageWidth`. */
const SIZE = 120;

const WORDMARK_MS = 140;
const PAGE_DELAY_MS = 90;
const PAGE_MS = 240;
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

SplashScreen.setOptions({ duration: 0, fade: false });

/** Mount it with the app's first real screen; it removes itself. */
export function LaunchScreen() {
  const [done, setDone] = useState(false);
  const still = useReducedMotion();
  const wordmark = useSharedValue(1);
  const page = useSharedValue(1);

  useEffect(() => {
    SplashScreen.hideAsync().catch((e) => console.warn("splash hide failed", e));
    // Two frames: this copy is on screen before anything moves.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        wordmark.value = withTiming(0, { duration: WORDMARK_MS, easing: EASE_OUT });
        page.value = withDelay(
          PAGE_DELAY_MS,
          withTiming(0, { duration: PAGE_MS, easing: EASE_OUT }, () => scheduleOnRN(setDone, true)),
        );
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [wordmark, page]);

  const pageStyle = useAnimatedStyle(() => ({ opacity: page.value }));
  const wordmarkStyle = useAnimatedStyle(() => ({
    opacity: wordmark.value,
    transform: [{ scale: still ? 1 : 0.94 + 0.06 * wordmark.value }],
  }));

  if (done) return null;
  return (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID="launch-screen"
      style={[styles.page, { backgroundColor: palettes[OPENED_IN].bg }, pageStyle]}
    >
      <Animated.View style={wordmarkStyle}>
        <Image source={WORDMARK[OPENED_IN]} style={styles.wordmark} fadeDuration={0} />
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  page: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center" },
  wordmark: { width: SIZE, height: SIZE },
});
