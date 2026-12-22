import { useEffect } from "react";
import { AppState, StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { Easing, cancelAnimation, createAnimatedComponent, useAnimatedProps, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import Svg, { Circle } from "react-native-svg";

import { AppSymbol, icons } from "@/components/Symbol";
import { useTalkStore } from "@/stores/talkStore";
import { makeStyles, useColors } from "@/theme";
import { MAX_MS } from "./clip";
import { abortTalk, checkMic, pressTalk, releaseTalk, setCanceling } from "./outbound";

const SIZE = 48;
const RING = 68;
const R = RING / 2 - 3;
const LENGTH = 2 * Math.PI * R;
/** How far the finger slides before letting go throws it away. */
const CANCEL_PX = 80;

const AnimatedCircle = createAnimatedComponent(Circle);

// Finger down records, finger up sends: nothing to aim at a second time. The
// ring is the 15 seconds running out.
const hold = Gesture.Pan()
  .runOnJS(true)
  .minDistance(0)
  .maxPointers(1)
  .shouldCancelWhenOutside(false)
  .onBegin(() => void pressTalk())
  .onUpdate((e) => setCanceling(e.translationX < -CANCEL_PX))
  .onFinalize(() => void releaseTalk());

export function TalkButton() {
  const styles = useStyles();
  const colors = useColors();
  const still = useReducedMotion();
  const phase = useTalkStore((s) => s.me.phase);
  const canceling = useTalkStore((s) => s.canceling);
  const on = phase === "recording";
  const grow = useSharedValue(1);
  const left = useSharedValue(1);

  useEffect(() => {
    void checkMic();
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active") abortTalk();
      else void checkMic();
    });
    return () => {
      sub.remove();
      abortTalk();
    };
  }, []);

  useEffect(() => {
    // Down at once under the finger; bigger once it's really listening.
    const to = phase === "starting" ? 0.94 : on && !still ? 1.12 : 1;
    grow.set(withSpring(to, { duration: 260, dampingRatio: 0.75 }));
    if (on) {
      left.set(1);
      left.set(withTiming(0, { duration: MAX_MS, easing: Easing.linear }));
    } else {
      cancelAnimation(left);
    }
  }, [phase, on, still, grow, left]);

  const body = useAnimatedStyle(() => ({ transform: [{ scale: grow.get() }] }));
  const ring = useAnimatedProps(() => ({ strokeDashoffset: LENGTH * (1 - left.get()) }));
  const tint = canceling ? colors.danger : colors.primary;
  return (
    <GestureDetector gesture={hold}>
      <Animated.View
        style={[styles.box, body]}
        accessible
        accessibilityRole="button"
        accessibilityLabel={on ? "Send your message" : "Talk to your buds"}
        accessibilityHint={on ? undefined : "Hold and speak. With a screen reader, activate to start and again to send"}
        accessibilityState={{ busy: on }}
        accessibilityActions={[{ name: "activate" }]}
        // A screen reader can't hold: one tap starts, the next one sends.
        onAccessibilityAction={() => void (useTalkStore.getState().me.phase === "recording" ? releaseTalk() : startByTap())}
        testID="room-talk"
      >
        {on ? (
          <View style={styles.ring} pointerEvents="none">
            <Svg width={RING} height={RING} style={styles.turn}>
              <AnimatedCircle cx={RING / 2} cy={RING / 2} r={R} stroke={tint} strokeWidth={3} strokeLinecap="round" fill="none" strokeDasharray={LENGTH} animatedProps={ring} />
            </Svg>
          </View>
        ) : null}
        <View style={[styles.fab, on && { backgroundColor: tint }]}>
          <AppSymbol
            name={canceling ? icons.trash : icons.mic}
            fallback={canceling ? icons.trash.fallback : icons.mic.fallback}
            size={22}
            tintColor={on ? (canceling ? colors.onStatus : colors.onPrimary) : colors.text}
          />
        </View>
      </Animated.View>
    </GestureDetector>
  );
}

async function startByTap(): Promise<void> {
  await pressTalk();
  // Not allowed yet, or no connection: letting go says so.
  if (useTalkStore.getState().me.phase === "starting") await releaseTalk();
}

const useStyles = makeStyles((colors) => ({
  box: { width: SIZE, height: SIZE },
  fab: { ...StyleSheet.absoluteFill, borderRadius: SIZE / 2, backgroundColor: colors.floating, elevation: 6, alignItems: "center", justifyContent: "center" },
  ring: { position: "absolute", left: (SIZE - RING) / 2, top: (SIZE - RING) / 2, width: RING, height: RING },
  turn: { transform: [{ rotate: "-90deg" }] },
}));
