import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import Animated, { FadeInDown, FadeOut, LinearTransition, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from "react-native-reanimated";

import { PressScale } from "@/components/PressScale";
import { AppSymbol, icons } from "@/components/Symbol";
import { fontFamily } from "@/constants/fonts";
import { colorForUser, onHue, radius, space } from "@/constants/theme";
import { useMembersStore } from "@/stores/membersStore";
import { useTalkStore } from "@/stores/talkStore";
import { makeStyles, useColors } from "@/theme";
import { micLevel } from "./audio";
import { clipLength } from "./clip";
import { dismissTalk, playWaiting } from "./inbound";

const BARS = [0.55, 0.85, 1, 0.75, 0.5];

/**
 * One bar beside the map buttons for everything about talking: your own
 * recording, whose voice this is, who is about to speak, and what you missed.
 */
export function TalkBar({ bottom }: { bottom: number }) {
  const styles = useStyles();
  const colors = useColors();
  const me = useTalkStore((s) => s.me);
  const canceling = useTalkStore((s) => s.canceling);
  const playing = useTalkStore((s) => s.playing);
  const unheard = useTalkStore((s) => s.unheard);
  const last = useTalkStore((s) => s.last);
  const talking = useTalkStore((s) => Object.keys(s.talking)[0]);
  const sent = useTalkStore((s) => s.sent);
  const members = useMembersStore((s) => s.members);
  const name = (id: string) => members[id]?.name || "A bud";

  if (me.phase === "recording") {
    return (
      <Shell bottom={bottom} testID="talk-mine">
        <Level tint={canceling ? colors.dangerText : colors.text} />
        <Text style={[styles.text, canceling && { color: colors.dangerText }]} numberOfLines={1}>
          {canceling ? "Let go to cancel" : "Let go to send"}
        </Text>
        <Text style={[styles.dim, styles.slide]} numberOfLines={1}>
          {canceling ? "" : "‹ Cancel"}
        </Text>
        <Clock from={me.startedAtMs} />
      </Shell>
    );
  }

  const clip = playing ?? unheard[0] ?? last;
  // Someone about to speak matters more than playing the last one again.
  if (talking && !playing && unheard.length === 0) {
    return (
      <Shell bottom={bottom} testID="talk-talking">
        <Face id={talking} name={name(talking)} />
        <Text style={styles.text} numberOfLines={1} accessibilityLiveRegion="polite">
          {`${name(talking)} is talking…`}
        </Text>
      </Shell>
    );
  }
  // Their voice first: it says as much as "Sent" does.
  if (sent && !playing) {
    return (
      <Shell bottom={bottom} testID="talk-sent">
        <AppSymbol name={icons.check} fallback={icons.check.fallback} size={20} tintColor={colors.text} />
        <Text style={styles.text} accessibilityLiveRegion="polite">
          Sent
        </Text>
      </Shell>
    );
  }
  if (!clip) return null;
  const who = name(clip.userId);
  const many = unheard.length > 1 && !playing;
  const label = playing ? who : many ? `${unheard.length} messages` : unheard.length > 0 ? who : `Play ${who} again`;
  return (
    <Shell bottom={bottom} testID="talk-bar">
      <PressScale
        style={styles.press}
        onPress={playWaiting}
        accessibilityRole="button"
        accessibilityLabel={playing ? `${who} is speaking. Stop` : many ? `Play ${unheard.length} messages` : `Play the message from ${who}`}
        testID="talk-play"
      >
        <Face id={clip.userId} name={who} />
        <Text style={styles.text} numberOfLines={1}>
          {label}
        </Text>
        {many ? null : <Text style={styles.dim}>{clipLength(clip.ms)}</Text>}
        <AppSymbol
          name={playing ? icons.stop : icons.play}
          fallback={playing ? icons.stop.fallback : icons.play.fallback}
          size={20}
          tintColor={colors.text}
        />
      </PressScale>
      {unheard.length > 0 && !playing ? (
        <PressScale onPress={dismissTalk} hitSlop={12} accessibilityRole="button" accessibilityLabel="Dismiss" testID="talk-dismiss">
          <AppSymbol name={icons.close} fallback={icons.close.fallback} size={18} tintColor={colors.textDim} />
        </PressScale>
      ) : null}
    </Shell>
  );
}

function Shell({ bottom, testID, children }: { bottom: number; testID: string; children: React.ReactNode }) {
  const styles = useStyles();
  return (
    <View style={[styles.place, { bottom }]} pointerEvents="box-none">
      <Animated.View entering={FadeInDown.duration(180)} exiting={FadeOut.duration(140)} layout={LinearTransition.duration(180)} style={styles.bar} testID={testID}>
        {children}
      </Animated.View>
    </View>
  );
}

function Face({ id, name }: { id: string; name: string }) {
  const styles = useStyles();
  return (
    <View style={[styles.face, { backgroundColor: colorForUser(id) }]}>
      <Text style={styles.letter}>{Array.from(name)[0]?.toUpperCase()}</Text>
    </View>
  );
}

/** Proof that it hears you: the microphone's own level, ten times a second. */
function Level({ tint }: { tint: string }) {
  const styles = useStyles();
  const level = useSharedValue(0);
  useEffect(() => {
    const t = setInterval(() => level.set(withTiming(micLevel(), { duration: 100 })), 100);
    return () => clearInterval(t);
  }, [level]);
  return (
    <View style={styles.level} importantForAccessibility="no-hide-descendants">
      {BARS.map((share, i) => (
        <Bar key={i} level={level} share={share} tint={tint} />
      ))}
    </View>
  );
}

function Bar({ level, share, tint }: { level: SharedValue<number>; share: number; tint: string }) {
  const style = useAnimatedStyle(() => ({ height: 4 + 16 * level.get() * share }));
  return <Animated.View style={[{ width: 3, borderRadius: 1.5, backgroundColor: tint }, style]} />;
}

function Clock({ from }: { from: number }) {
  const styles = useStyles();
  const [now, setNow] = useState(from);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);
  return <Text style={[styles.dim, styles.clock]}>{`0:${String(Math.max(0, Math.floor((now - from) / 1000))).padStart(2, "0")}`}</Text>;
}

const useStyles = makeStyles((colors) => ({
  // Beside the map buttons, never under them.
  place: { position: "absolute", left: 16, right: 16 + 48 + 20, alignItems: "flex-end" },
  bar: {
    maxWidth: "100%",
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    paddingHorizontal: 12,
    borderRadius: radius.full,
    backgroundColor: colors.floating,
    elevation: 6,
  },
  press: { flexDirection: "row", alignItems: "center", gap: space.sm, flexShrink: 1, minHeight: 48 },
  text: { color: colors.text, fontSize: 15, fontFamily: fontFamily.semiBold, flexShrink: 1 },
  dim: { color: colors.textDim, fontSize: 13, fontFamily: fontFamily.medium },
  slide: { flexShrink: 1 },
  clock: { fontVariant: ["tabular-nums"], minWidth: 30, textAlign: "right" },
  face: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  letter: { color: onHue.label, fontSize: 13, fontFamily: fontFamily.bold },
  level: { flexDirection: "row", alignItems: "center", gap: 2, height: 24 },
}));
