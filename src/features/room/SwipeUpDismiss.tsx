import type { ReactNode } from "react";
import { useMemo } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

// Cards that drop in from the top leave the same way: flick or drag them
// up and they go with the finger. Pulled down they only give a little.
// Taps inside still work (the pan starts after 8px).
const AWAY_PX = 28;
const FLICK = -350;
const BACK = { duration: 260, dampingRatio: 0.85, reduceMotion: ReduceMotion.System } as const;

export function SwipeUpDismiss({
  onDismiss,
  style,
  children,
  down = false,
}: {
  onDismiss: () => void;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
  /** For cards that rise from the bottom: the same gesture, mirrored. */
  down?: boolean;
}) {
  const y = useSharedValue(0);
  const height = useSharedValue(60);
  const dir = down ? -1 : 1;
  const pan = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetY([-8, 8])
        .failOffsetX([-20, 20])
        .onUpdate((e) => {
          y.set(e.translationY * dir < 0 ? e.translationY : e.translationY * 0.15);
        })
        .onEnd((e) => {
          const moved = e.translationY * dir;
          const speed = e.velocityY * dir;
          if (moved < 0 && (moved < -AWAY_PX || speed < FLICK)) {
            // Keep going at least as fast as the finger was.
            const left = Math.max(0, height.get() + 40 + y.get() * dir);
            const ms = Math.min(180, Math.max(80, (left / Math.max(1, -speed)) * 1000));
            y.set(
              withTiming(y.get() - left * dir, { duration: ms }, (done) => {
                if (done) scheduleOnRN(onDismiss);
              }),
            );
            return;
          }
          y.set(withSpring(0, { ...BACK, velocity: e.velocityY }));
        }),
    [onDismiss, y, height, dir],
  );
  const moved = useAnimatedStyle(() => ({
    transform: [{ translateY: y.get() }],
    opacity: 1 + Math.min(0, y.get() * dir) / (height.get() + 40),
  }));
  return (
    <GestureDetector gesture={pan}>
      <Animated.View style={[style, moved]} onLayout={(e) => height.set(e.nativeEvent.layout.height)}>
        {children}
      </Animated.View>
    </GestureDetector>
  );
}
