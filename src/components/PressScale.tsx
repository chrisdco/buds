import { useState } from "react";
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from "react-native";
import { createAnimatedComponent, cubicBezier, useReducedMotion } from "react-native-reanimated";

const AnimatedPressable = createAnimatedComponent(Pressable);

// The Button's press feel (ui.tsx: 3% over 120 ms, strong ease-out) for
// everything else that floats or stands alone: map buttons, chips, tiles.
// Full-width rows and text links keep a plain dim: a whole row shrinking
// reads as the list moving. Reduced motion keeps only the dim.
const TRANSITION = {
  transitionProperty: ["transform", "opacity"],
  transitionDuration: "120ms",
  transitionTimingFunction: cubicBezier(0.23, 1, 0.32, 1),
} as unknown as ViewStyle;
const REST: ViewStyle = { transform: [{ scale: 1 }], opacity: 1 };
const PRESSED: ViewStyle = { transform: [{ scale: 0.97 }], opacity: 0.85 };
const PRESSED_STILL: ViewStyle = { transform: [{ scale: 1 }], opacity: 0.85 };

export type PressScaleProps = Omit<PressableProps, "style"> & { style?: StyleProp<ViewStyle> };

export function PressScale({ style, onPressIn, onPressOut, ...rest }: PressScaleProps) {
  const [pressed, setPressed] = useState(false);
  const still = useReducedMotion();
  return (
    <AnimatedPressable
      {...rest}
      onPressIn={(e) => {
        setPressed(true);
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        setPressed(false);
        onPressOut?.(e);
      }}
      style={[TRANSITION, REST, style, pressed && (still ? PRESSED_STILL : PRESSED)]}
    />
  );
}
