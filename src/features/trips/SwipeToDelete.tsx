import type { ReactNode } from "react";
import { Pressable, Text } from "react-native";
import ReanimatedSwipeable from "react-native-gesture-handler/ReanimatedSwipeable";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

import { AppSymbol, icons } from "@/components/Symbol";
import { space } from "@/constants/theme";
import { fontFamily } from "@/constants/fonts";
import { makeStyles, useColors } from "@/theme";

const ACTION_W = 92;
const CLOSE_GAP = { duration: 200, easing: Easing.bezier(0.23, 1, 0.32, 1) };

/**
 * A GroupedCard row you can swipe left to reveal a red action (Gmail /
 * iOS Mail); tapping the action runs it. The row spans the card edge to
 * edge so the action slides in from the card's rim, not from inside its
 * padding. The row folds shut before it goes, so what's below slides up
 * instead of jumping.
 */
export function SwipeToDelete({
  label = "Delete",
  onDelete,
  testID,
  children,
}: {
  label?: string;
  onDelete: () => void;
  testID?: string;
  children: ReactNode;
}) {
  const styles = useStyles();
  const colors = useColors();
  const height = useSharedValue(0);
  // 1 = open (natural height), 0 = folded away.
  const open = useSharedValue(1);
  const fold = useAnimatedStyle(() =>
    open.get() === 1 ? {} : { height: height.get() * open.get(), opacity: open.get(), overflow: "hidden" as const },
  );
  const remove = () => {
    open.set(
      withTiming(0, CLOSE_GAP, (done) => {
        if (done) scheduleOnRN(onDelete);
      }),
    );
  };
  return (
    <Animated.View
      style={[styles.container, fold]}
      onLayout={(e) => {
        if (open.get() === 1) height.set(e.nativeEvent.layout.height);
      }}
    >
      <ReanimatedSwipeable
        friction={1.6}
        rightThreshold={ACTION_W / 2}
        overshootRight={false}
        childrenContainerStyle={styles.row}
        renderRightActions={() => (
          <Pressable
            style={({ pressed }) => [styles.action, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={label}
            testID={testID}
            onPress={remove}
          >
            <AppSymbol name={icons.trash} size={20} tintColor={colors.onStatus} />
            <Text style={styles.actionText}>{label}</Text>
          </Pressable>
        )}
      >
        {children}
      </ReanimatedSwipeable>
    </Animated.View>
  );
}

const useStyles = makeStyles((colors) => ({
  // Cancel GroupedCard's horizontal padding; the row re-applies it.
  container: { marginHorizontal: -space.md },
  row: { backgroundColor: colors.surface, paddingHorizontal: space.md },
  action: {
    width: ACTION_W,
    backgroundColor: colors.danger,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
  actionText: {
    color: colors.onStatus,
    fontFamily: fontFamily.semiBold,
    fontSize: 13,
  },
  pressed: { opacity: 0.8 },
}));
