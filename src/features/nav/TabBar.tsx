import { GlassView, isLiquidGlassAvailable } from "expo-glass-effect";
import type { BottomTabBarProps } from "expo-router/tabs";
import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import Animated, { Easing, useAnimatedStyle, withTiming } from "react-native-reanimated";

import { AppSymbol, icons } from "@/components/Symbol";
import { radius } from "@/constants/theme";
import { fontFamily } from "@/constants/fonts";
import { tabBarHidden } from "@/features/nav/TabScrollView";
import { makeStyles, useColors } from "@/theme";

// Floating tab bar for expo-router's (stable, JS) Tabs: one component on
// both platforms, like Uber/Instagram, instead of the alpha native tabs.
// The pill floats over the screen (content scrolls behind it, roots end in
// TabBarClearance). On iOS 26 the pill is real Liquid Glass via
// expo-glass-effect; elsewhere the same shape is a solid elevated surface.
// Scrolling down in a TabScrollView tucks it away; scrolling up returns it.
const TABS = {
  index: { label: "Home", testID: "tab-home", icon: icons.home },
  trips: { label: "Trips", testID: "tab-trips", icon: icons.trips },
  profile: { label: "Profile", testID: "tab-profile", icon: icons.profile },
} as const;

const glass = isLiquidGlassAvailable();
// Same ease-out as every other surface; reduced motion jumps (the default).
const SLIDE = { duration: 200, easing: Easing.bezier(0.23, 1, 0.32, 1) };
const BAR_MARGIN = 8;
// Uber-reference proportions: a compact capsule sized to its tabs and
// centered, not a full-width slab.
const TAB_W = 84;

export function TabBar({ state, navigation, insets }: BottomTabBarProps) {
  const styles = useStyles();
  const colors = useColors();
  const [barH, setBarH] = useState(80);

  // A freshly focused tab always starts with the bar visible.
  useEffect(() => {
    tabBarHidden.value = 0;
  }, [state.index]);

  const offscreen = barH + insets.bottom + BAR_MARGIN;
  const slide = useAnimatedStyle(() => ({
    transform: [{ translateY: withTiming(tabBarHidden.value * offscreen, SLIDE) }],
  }));

  const items = state.routes.map((route, index) => {
    const tab = TABS[route.name as keyof typeof TABS];
    if (!tab) return null;
    const selected = state.index === index;
    return (
      <Pressable
        key={route.key}
        style={({ pressed }) => [styles.tab, pressed && styles.tabPressed]}
        accessibilityRole="button"
        accessibilityLabel={tab.label}
        accessibilityHint={selected ? `${tab.label}, current tab` : `Go to ${tab.label}`}
        accessibilityState={{ selected }}
        testID={tab.testID}
        hitSlop={4}
        onPress={() => {
          const event = navigation.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
          if (!selected && !event.defaultPrevented) navigation.navigate(route.name, route.params);
        }}
      >
        <View style={styles.pill}>
          {/* Selected fill mounts/unmounts with its final paint instead of
          mutating backgroundColor on the pill: on Fabric/Android a bg-only
          update can drop the view's borderRadius, turning the capsule
          into a box after navigating away and back. */}
          {selected ? <View style={[styles.pillFill, glass && styles.pillFillGlass]} pointerEvents="none" /> : null}
          <AppSymbol
            name={{ ios: tab.icon.ios, android: tab.icon.android }}
            fallback={tab.icon.fallback}
            size={22}
            tintColor={selected ? colors.text : colors.textDim}
          />
          <Text style={[styles.label, selected && styles.labelSelected]}>{tab.label}</Text>
        </View>
      </Pressable>
    );
  });

  return (
    // Absolute over the scene: the margins around the pill stay see-through.
    <Animated.View
      style={[styles.wrap, { paddingBottom: insets.bottom + BAR_MARGIN }, slide]}
      pointerEvents="box-none"
    >
      {glass ? (
        <GlassView
          glassEffectStyle="regular"
          colorScheme="dark"
          isInteractive
          style={[styles.bar, styles.barGlass]}
          onLayout={(e) => setBarH(e.nativeEvent.layout.height)}
        >
          {items}
        </GlassView>
      ) : (
        <View style={[styles.bar, styles.barSolid]} onLayout={(e) => setBarH(e.nativeEvent.layout.height)}>
          {items}
        </View>
      )}
    </Animated.View>
  );
}

const useStyles = makeStyles((colors) => ({
  wrap: { position: "absolute", left: 0, right: 0, bottom: 0, alignItems: "center" },
  bar: {
    flexDirection: "row",
    borderRadius: radius.full,
    padding: 4,
  },
  barGlass: { overflow: "hidden" },
  barSolid: {
    backgroundColor: colors.surfaceAlt,
    // Elevated above content like Uber's floating bar (Android shadow).
    // elevation is the whole shadow on Android: the legacy shadow* props
    // are iOS-only no-ops here, so they stay out (native-ui skill).
    elevation: 8,
  },
  tab: { width: TAB_W, alignItems: "center", justifyContent: "center", minHeight: 50 },
  tabPressed: { opacity: 0.7 },
  pill: {
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    width: TAB_W - 4,
    paddingVertical: 6,
    borderRadius: radius.full,
    backgroundColor: "transparent",
  },
  pillFill: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: colors.raised,
    borderRadius: radius.full,
  },
  // On glass a solid fill would punch a hole; a light wash reads as selected.
  pillFillGlass: { backgroundColor: colors.wash },
  label: { color: colors.textDim, fontSize: 12, fontFamily: fontFamily.medium },
  labelSelected: { color: colors.text, fontFamily: fontFamily.semiBold },
}));
