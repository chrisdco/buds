import type { ComponentRef, Ref } from "react";
import { ActivityIndicator, Image, StyleSheet, Text, View } from "react-native";
import Animated, { FadeOut, Keyframe, LinearTransition } from "react-native-reanimated";

import { PressScale } from "@/components/PressScale";
import { AppSymbol, icons } from "@/components/Symbol";
import { fontFamily } from "@/constants/fonts";
import { colorForUser, onHue, radius } from "@/constants/theme";
import { makeStyles, useColors } from "@/theme";

// One square of the album. New ones pop in a few at a time, removed ones
// fade and the rest slide up.
const MOVE = LinearTransition.duration(220);
const POP = { 0: { opacity: 0, transform: [{ scale: 0.94 }] }, 100: { opacity: 1, transform: [{ scale: 1 }] } };
const LEAVE = FadeOut.duration(140);
const STAGGER_MS = 28;
const STAGGER_MAX = 9;

export function PhotoCell({
  uri,
  size,
  index,
  owner,
  sending,
  label,
  onPress,
  ref,
  testID,
}: {
  uri: string | undefined;
  size: number;
  index: number;
  owner?: { id: string; name: string };
  sending?: "sending" | "waiting";
  label: string;
  onPress?: () => void;
  ref?: Ref<ComponentRef<typeof View>>;
  testID?: string;
}) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <Animated.View
      entering={new Keyframe(POP).duration(200).delay(Math.min(index, STAGGER_MAX) * STAGGER_MS)}
      exiting={LEAVE}
      layout={MOVE}
    >
      <PressScale onPress={onPress} disabled={!onPress} accessibilityRole="imagebutton" accessibilityLabel={label} testID={testID}>
        <View ref={ref} collapsable={false} style={[styles.cell, { width: size, height: size }]}>
          {uri ? <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : null}
          {sending ? (
            <View style={[StyleSheet.absoluteFill, styles.sending]}>
              {sending === "sending" ? (
                <ActivityIndicator color={colors.text} />
              ) : (
                <AppSymbol name={icons.upload} fallback={icons.upload.fallback} size={22} tintColor={colors.text} />
              )}
            </View>
          ) : null}
          {owner && !sending ? (
            <View style={[styles.owner, { backgroundColor: colorForUser(owner.id) }]}>
              <Text style={styles.initial} allowFontScaling={false}>
                {(Array.from(owner.name.trim())[0] ?? "?").toUpperCase()}
              </Text>
            </View>
          ) : null}
        </View>
      </PressScale>
    </Animated.View>
  );
}

const useStyles = makeStyles((colors) => ({
  cell: { borderRadius: radius.sm, overflow: "hidden", backgroundColor: colors.surface },
  sending: { alignItems: "center", justifyContent: "center", backgroundColor: colors.scrim, opacity: 0.72 },
  owner: {
    position: "absolute",
    right: 5,
    bottom: 5,
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: colors.bg,
    alignItems: "center",
    justifyContent: "center",
  },
  initial: { fontSize: 11, fontFamily: fontFamily.bold, color: onHue.label },
}));
