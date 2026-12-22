import { useCallback, useEffect, type ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
  type WithTimingConfig,
} from "react-native-reanimated";

import { pair as pairColors } from "@/constants/theme";
import { useSessionStore } from "@/stores/sessionStore";

// The Pair: two buds who wait, travel and arrive together (docs/design.md
// "The Pair"). Small, one per screen, never on the map (it would read as a
// person), and Settings can turn it off, which leaves `fallback`.
//
// Each bud is a handful of numbers on the UI thread; a pose is where those
// numbers head. Poses start from wherever the buds are, so one runs into
// the next instead of cutting.

export type PairPose =
  /** Apart, looking around: nobody else is here yet. */
  | "waiting"
  /** Hopping along: loading, on the way. */
  | "moving"
  /** Looking left and right: nothing found. */
  | "searching"
  /** They run into each other and hop: everyone's here. */
  | "together"
  /** The two become one map pin: you've arrived. */
  | "arrived"
  /** Leaning on each other, eyes shut: the trip's over. */
  | "over";


const OUT = Easing.bezier(0.23, 1, 0.32, 1);
const UP = Easing.out(Easing.quad);
const DOWN = Easing.in(Easing.quad);
const IDLE_BEATS = 24;

interface Bud {
  /** Offsets in body widths; y is up when negative. */
  x: SharedValue<number>;
  y: SharedValue<number>;
  /** Height stretch; the width gives the other way. */
  sy: SharedValue<number>;
  rot: SharedValue<number>;
  /** 0 open, 1 shut. */
  lid: SharedValue<number>;
  /** 0 dot eyes, 1 smiling arcs. */
  happy: SharedValue<number>;
  gx: SharedValue<number>;
  gy: SharedValue<number>;
  /** Overall size: the second bud shrinks into the first for the pin. */
  size: SharedValue<number>;
  /** 0 round, 1 map pin. */
  pin: SharedValue<number>;
}

function useBud(x: number): Bud {
  return {
    x: useSharedValue(x),
    y: useSharedValue(0),
    sy: useSharedValue(1),
    rot: useSharedValue(0),
    lid: useSharedValue(0),
    happy: useSharedValue(0),
    gx: useSharedValue(0),
    gy: useSharedValue(0),
    size: useSharedValue(1),
    pin: useSharedValue(0),
  };
}

type Channel = keyof Bud;
type Goal = Partial<Record<Channel, number>>;
const REST: Record<Channel, number> = { x: 0, y: 0, sy: 1, rot: 0, lid: 0, happy: 0, gx: 0, gy: 0, size: 1, pin: 0 };
const APART = 0.6;
const TOUCHING = 0.46;

/** Where each pose ends up: [blue, teal]. Reduced motion jumps straight here. */
const GOALS: Record<PairPose, [Goal, Goal]> = {
  waiting: [{ x: -APART }, { x: APART }],
  moving: [{ x: -0.54, gx: 1 }, { x: 0.54, gx: 1 }],
  searching: [{ x: -0.54 }, { x: 0.54 }],
  together: [{ x: -TOUCHING, happy: 1 }, { x: TOUCHING, happy: 1 }],
  arrived: [{ x: 0, happy: 1, pin: 1 }, { x: 0, size: 0 }],
  over: [{ x: -0.52, rot: 7, lid: 1 }, { x: 0.52, rot: -9, lid: 1 }],
};

const to = (v: number, ms: number, easing: WithTimingConfig["easing"] = OUT) => withTiming(v, { duration: ms, easing });
const CHANNELS = Object.keys(REST) as Channel[];

/**
 * What `play` animates itself, [blue, teal]. `settle` leaves these alone: a
 * delayed animation lets the one before it run on through the delay, so
 * settling them first would give the ending away.
 */
const PLAYED: Record<PairPose, [Channel[], Channel[]]> = {
  waiting: [["gx"], ["gx"]],
  moving: [["y", "sy"], ["y", "sy"]],
  searching: [["gx", "rot"], ["gx", "rot"]],
  together: [["x", "happy", "y", "sy"], ["x", "happy", "y", "sy"]],
  arrived: [["x", "y", "sy", "pin", "happy"], ["x", "size"]],
  over: [["lid", "sy"], ["lid", "sy"]],
};

function settle(b: Bud, goal: Goal, still: boolean, played: Channel[]): void {
  for (const c of CHANNELS) {
    if (!still && played.includes(c)) continue;
    const v = goal[c] ?? REST[c];
    if (still) b[c].set(v);
    else if (c === "x" || c === "rot") b[c].set(withSpring(v, { duration: 420, dampingRatio: 0.7 }));
    else b[c].set(to(v, 220));
  }
}

/** Crouch, jump, land soft. */
function hop(b: Bud, delay: number, times: number, pauseMs = 260): void {
  b.y.set(
    withDelay(delay, withRepeat(withSequence(to(0, 90), to(-0.3, 170, UP), to(0, 160, DOWN), to(0, 90 + pauseMs)), times)),
  );
  b.sy.set(
    withDelay(
      delay,
      withRepeat(withSequence(to(0.86, 90), to(1.08, 170), to(1, 160), to(0.88, 90), to(1, pauseMs)), times),
    ),
  );
}

function nod(b: Bud, delay = 0): void {
  b.gy.set(withDelay(delay, withSequence(to(1, 110), to(0, 130), to(1, 110), to(0, 160))));
  b.sy.set(withDelay(delay, withSequence(to(0.92, 110), to(1, 130), to(0.92, 110), to(1, 160))));
}

function blink(b: Bud, delay = 0): void {
  b.lid.set(withDelay(delay, withSequence(to(1, 70), to(0, 110))));
}

function glance(b: Bud, dir: number): void {
  b.gx.set(withSequence(to(dir, 140), withDelay(800, to(0, 180))));
}

function play(pose: PairPose, a: Bud, b: Bud): void {
  switch (pose) {
    case "waiting":
      // Out for the others, then at each other.
      a.gx.set(withSequence(withDelay(500, to(-1, 140)), withDelay(700, to(1, 160)), withDelay(700, to(0, 180))));
      b.gx.set(withSequence(withDelay(650, to(1, 140)), withDelay(550, to(-1, 160)), withDelay(700, to(0, 180))));
      return;
    case "moving":
      hop(a, 0, -1);
      hop(b, 190, -1);
      return;
    case "searching": {
      const look = () => withSequence(to(-1, 140), withDelay(420, to(1, 160)), withDelay(420, to(-1, 160)), withDelay(420, to(0, 180)));
      a.gx.set(withDelay(200, look()));
      b.gx.set(withDelay(260, look()));
      const lean = () => withSequence(to(-5, 180), withDelay(400, to(5, 220)), withDelay(360, to(-5, 220)), withDelay(360, to(0, 220)));
      a.rot.set(withDelay(200, lean()));
      b.rot.set(withDelay(260, lean()));
      return;
    }
    case "together":
      // A run-up, the bump, then a hop each.
      a.x.set(withSequence(to(-0.7, 140), withSpring(-TOUCHING, { duration: 380, dampingRatio: 0.55 })));
      b.x.set(withSequence(to(0.7, 140), withSpring(TOUCHING, { duration: 380, dampingRatio: 0.55 })));
      a.happy.set(withDelay(300, to(1, 140)));
      b.happy.set(withDelay(300, to(1, 140)));
      hop(a, 480, 2, 60);
      hop(b, 570, 2, 60);
      return;
    case "arrived":
      a.x.set(withSpring(0, { duration: 340, dampingRatio: 0.9 }));
      b.x.set(withSpring(0, { duration: 340, dampingRatio: 0.9 }));
      b.size.set(withDelay(140, to(0, 160)));
      // One jump up as a dot, down as a pin.
      a.y.set(withDelay(260, withSequence(to(0, 80), to(-0.32, 180, UP), to(0, 150, DOWN))));
      a.sy.set(
        withDelay(260, withSequence(to(0.84, 80), to(1.1, 180), to(1, 150), to(0.8, 80), withSpring(1, { duration: 380, dampingRatio: 0.45 }))),
      );
      a.pin.set(withDelay(360, to(1, 180)));
      a.happy.set(withDelay(680, to(1, 140)));
      return;
    case "over": {
      a.lid.set(withDelay(700, to(1, 260)));
      b.lid.set(withDelay(950, to(1, 260)));
      const breathe = () => withRepeat(withSequence(to(1.05, 1300, Easing.inOut(Easing.quad)), to(1, 1300, Easing.inOut(Easing.quad))), 4);
      a.sy.set(withDelay(1300, breathe()));
      b.sy.set(withDelay(1550, breathe()));
      return;
    }
  }
}

/** Now and then, while at rest: mostly a blink, sometimes a look, rarely a nod. */
function idleBeat(pose: PairPose, a: Bud, b: Bud): void {
  const r = Math.random();
  const [one, other] = Math.random() < 0.5 ? [a, b] : [b, a];
  // Smiling eyes don't blink; a nod still reads.
  if (pose === "together" || r > 0.9) {
    nod(one);
    nod(other, 260);
  } else if (r > 0.6) {
    glance(a, Math.random() < 0.5 ? 1 : -1);
    glance(b, Math.random() < 0.5 ? 1 : -1);
  } else {
    blink(one);
    if (Math.random() < 0.4) blink(other, 90);
  }
}

export function Pair({
  pose,
  size = 32,
  fallback = null,
  onPress,
}: {
  pose: PairPose;
  /** Height; it's 1.75 times as wide. */
  size?: number;
  /** Shown when the Pair is off in Settings. */
  fallback?: ReactNode;
  /** Makes it tappable: they nod, then this runs. */
  onPress?: () => void;
}) {
  const on = useSessionStore((s) => s.showPair);
  return on ? <Buds pose={pose} size={size} onPress={onPress} /> : fallback;
}

function Buds({ pose, size, onPress }: { pose: PairPose; size: number; onPress?: () => void }) {
  const still = useReducedMotion();
  const a = useBud(-APART);
  const b = useBud(APART);
  // The buds are stable sets of shared values: only the pose drives this.
  useEffect(() => {
    const [ga, gb] = GOALS[pose];
    const [pa, pb] = PLAYED[pose];
    settle(a, ga, still, pa);
    settle(b, gb, still, pb);
    if (still) return;
    play(pose, a, b);
    if (pose !== "waiting" && pose !== "searching" && pose !== "together") return;
    let beats = 0;
    let timer: ReturnType<typeof setTimeout>;
    const next = () => {
      timer = setTimeout(
        () => {
          idleBeat(pose, a, b);
          if (++beats < IDLE_BEATS) next();
        },
        3_500 + Math.random() * 3_500,
      );
    };
    next();
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pose, still]);

  const press = useCallback(() => {
    if (!still) {
      nod(a);
      nod(b, 120);
    }
    onPress?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [still, onPress]);

  const d = size * 0.74;
  const art = (
    <View style={[styles.stage, { width: size * 1.75, height: size }]}>
      <BudView bud={b} d={d * 0.88} unit={d} color={pairColors.teal} />
      <BudView bud={a} d={d} unit={d} color={pairColors.blue} />
    </View>
  );
  if (!onPress) {
    return (
      <View accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden testID={`pair-${pose}`}>
        {art}
      </View>
    );
  }
  return (
    <Pressable onPress={press} hitSlop={8} accessibilityRole="button" accessibilityLabel="Two little buds" testID={`pair-${pose}`}>
      {art}
    </Pressable>
  );
}

/** One bud: a round body whose lower corner can sharpen into a pin's tip. */
function BudView({ bud, d, unit, color }: { bud: Bud; d: number; unit: number; color: string }) {
  const place = useAnimatedStyle(() => ({
    transform: [
      { translateX: bud.x.get() * unit },
      // A pin's tip reaches a fifth of a body lower: lift it to stand on it.
      { translateY: bud.y.get() * unit - bud.pin.get() * d * 0.19 },
      { rotate: `${bud.rot.get()}deg` },
      { scaleX: bud.size.get() * (2 - bud.sy.get()) },
      { scaleY: bud.size.get() * bud.sy.get() },
    ],
  }));
  const body = useAnimatedStyle(() => ({
    borderBottomRightRadius: (d / 2) * (1 - bud.pin.get() * 0.9),
  }));
  const face = useAnimatedStyle(() => ({
    transform: [{ translateX: bud.gx.get() * d * 0.1 }, { translateY: bud.gy.get() * d * 0.1 }],
  }));
  const e = d * 0.17;
  const stroke = Math.max(1, d * 0.07);
  // Squashing the dot all the way leaves a pointed sliver: near shut, a round
  // bar takes over.
  const dot = useAnimatedStyle(() => ({
    opacity: (1 - bud.happy.get()) * (bud.lid.get() < 0.7 ? 1 : 0),
    transform: [{ scaleX: 1 + bud.lid.get() * 0.2 }, { scaleY: 1 - bud.lid.get() * 0.72 }],
  }));
  const shut = useAnimatedStyle(() => ({
    opacity: (1 - bud.happy.get()) * (bud.lid.get() < 0.7 ? 0 : 1),
  }));
  const smile = useAnimatedStyle(() => ({
    opacity: bud.happy.get(),
    transform: [{ scaleY: 0.4 + bud.happy.get() * 0.6 }],
  }));
  const arc = e * 1.7;
  const eye = (side: number) => (
    <View key={side} style={[styles.eye, { left: d / 2 + side * d * 0.18 - arc / 2, width: arc, height: arc }]}>
      <Animated.View style={[{ width: e, height: e, borderRadius: e / 2, backgroundColor: pairColors.face }, dot]} />
      <Animated.View
        style={[styles.shut, { width: arc * 0.84, height: stroke, borderRadius: stroke / 2, left: arc * 0.08, top: (arc - stroke) / 2 }, shut]}
      />
      {/* The top half of a ring: clipped, since uneven borders draw badly. Two
          dots round off its ends. */}
      <Animated.View style={[styles.smile, { width: arc, height: arc / 2, top: arc * 0.2 }, smile]}>
        <View style={[styles.ring, { height: arc / 2 }]}>
          <View style={{ width: arc, height: arc, borderRadius: arc / 2, borderWidth: stroke, borderColor: pairColors.face }} />
        </View>
        <View style={[styles.cap, { left: 0, bottom: -stroke / 2, width: stroke, height: stroke, borderRadius: stroke / 2 }]} />
        <View style={[styles.cap, { right: 0, bottom: -stroke / 2, width: stroke, height: stroke, borderRadius: stroke / 2 }]} />
      </Animated.View>
    </View>
  );
  return (
    <Animated.View style={[styles.bud, { width: d, height: d, marginLeft: -d / 2 }, place]}>
      <Animated.View style={[styles.body, { borderRadius: d / 2, backgroundColor: color }, body]} />
      <Animated.View style={[styles.face, { top: d * 0.44 - arc / 2, height: arc }, face]}>
        {eye(-1)}
        {eye(1)}
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  stage: { overflow: "visible" },
  // Squash and lean from the ground, not from the middle.
  bud: { position: "absolute", left: "50%", bottom: 0, transformOrigin: "50% 100%" },
  // Turned so the sharpened corner points straight down; a circle doesn't show it.
  body: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, transform: [{ rotate: "45deg" }] },
  face: { position: "absolute", left: 0, right: 0 },
  eye: { position: "absolute", top: 0, alignItems: "center", justifyContent: "center" },
  shut: { position: "absolute", backgroundColor: pairColors.face },
  smile: { position: "absolute", left: 0 },
  ring: { overflow: "hidden" },
  cap: { position: "absolute", backgroundColor: pairColors.face },
});
