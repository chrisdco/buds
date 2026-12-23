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
// top of the app from the first render, the system's copy goes away unseen,
// and then the wordmark leaves first and the page behind it opens. About a
// third of a second: you see it on every start.
//
// The order matters. The system's copy may only go once this one is on
// screen with its picture loaded, or a frame of spinner or bare page shows.

// Match what the system drew. That's the theme picked in Buds where Android
// remembers it (12 and later, modules/app-night-mode), else the phone's.
// Read here, before the saved theme is applied.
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
/** If the picture never reports in, open the app without it. */
const PICTURE_WAIT_MS = 1000;
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

SplashScreen.setOptions({ duration: 0, fade: false });

/** Runs `fn` after `n` frames, so what was just rendered is on screen. */
function afterFrames(n: number, fn: () => void): () => void {
  let frame = requestAnimationFrame(function step() {
    n -= 1;
    if (n > 0) frame = requestAnimationFrame(step);
    else fn();
  });
  return () => cancelAnimationFrame(frame);
}

/** Mount it from the first render; once `ready` it hands over and goes. */
export function LaunchScreen({ ready }: { ready: boolean }) {
  const [painted, setPainted] = useState(false);
  const [done, setDone] = useState(false);
  const still = useReducedMotion();
  const wordmark = useSharedValue(1);
  const page = useSharedValue(1);

  useEffect(() => {
    if (!ready || painted) return;
    const giveUp = setTimeout(() => setPainted(true), PICTURE_WAIT_MS);
    return () => clearTimeout(giveUp);
  }, [ready, painted]);

  useEffect(() => {
    if (!ready || !painted) return;
    let cancel = afterFrames(2, () => {
      SplashScreen.hideAsync().catch((e) => console.warn("splash hide failed", e));
      cancel = afterFrames(2, () => {
        wordmark.value = withTiming(0, { duration: WORDMARK_MS, easing: EASE_OUT });
        page.value = withDelay(
          PAGE_DELAY_MS,
          withTiming(0, { duration: PAGE_MS, easing: EASE_OUT }, () => scheduleOnRN(setDone, true)),
        );
      });
    });
    return () => cancel();
  }, [ready, painted, wordmark, page]);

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
        <Image source={WORDMARK[OPENED_IN]} style={styles.wordmark} fadeDuration={0} onLoadEnd={() => setPainted(true)} />
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  page: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center" },
  wordmark: { width: SIZE, height: SIZE },
});
