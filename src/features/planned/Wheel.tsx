import * as Haptics from "expo-haptics";
import { useRef, useState } from "react";
import { Pressable, ScrollView, Text, View, type ScrollViewInstance } from "react-native";

import { fontFamily } from "@/constants/fonts";
import { makeStyles } from "@/theme";

export const WHEEL_ROW = 44;

/**
 * One column of a time wheel: three rows, the middle one is the pick. It
 * reports while it moves, so the line above the wheel is always true.
 * Screen readers get one adjustable control, not a list of numbers.
 */
export function Wheel({
  items,
  index,
  onIndex,
  label,
  testID,
}: {
  items: string[];
  index: number;
  onIndex: (i: number) => void;
  label: string;
  testID: string;
}) {
  const styles = useStyles();
  const ref = useRef<ScrollViewInstance>(null);
  // The wheel owns its position after the first frame: feeding the parent's
  // value back in would fight the finger.
  const [start] = useState({ x: 0, y: index * WHEEL_ROW });
  const shown = useRef(index);

  const settle = (y: number) => {
    const i = Math.min(items.length - 1, Math.max(0, Math.round(y / WHEEL_ROW)));
    if (i === shown.current) return;
    shown.current = i;
    void Haptics.selectionAsync().catch(() => {});
    onIndex(i);
  };
  const goTo = (i: number) => {
    if (i < 0 || i >= items.length) return;
    ref.current?.scrollTo({ y: i * WHEEL_ROW, animated: true });
  };

  return (
    <View
      style={styles.wheel}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ text: items[index] }}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={(e) => goTo(shown.current + (e.nativeEvent.actionName === "increment" ? 1 : -1))}
    >
      <ScrollView
        ref={ref}
        testID={testID}
        contentOffset={start}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        snapToInterval={WHEEL_ROW}
        decelerationRate="fast"
        overScrollMode="never"
        scrollEventThrottle={16}
        onScroll={(e) => settle(e.nativeEvent.contentOffset.y)}
      >
        {items.map((item, i) => (
          <Pressable key={item} style={styles.row} onPress={() => goTo(i)}>
            <Text style={[styles.text, i === index && styles.on]} maxFontSizeMultiplier={1.3}>
              {item}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  wheel: { flex: 1, height: WHEEL_ROW * 3 },
  content: { paddingVertical: WHEEL_ROW },
  row: { height: WHEEL_ROW, alignItems: "center", justifyContent: "center" },
  text: { color: colors.textDim, fontSize: 18, fontFamily: fontFamily.medium, fontVariant: ["tabular-nums"] },
  on: { color: colors.text, fontSize: 22, fontFamily: fontFamily.semiBold },
}));
