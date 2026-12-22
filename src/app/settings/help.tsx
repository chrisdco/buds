import * as Linking from "expo-linking";
import { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";

import { GroupedCard, GroupLabel, ListRow, NavHeader } from "@/components/layout";
import { AppSymbol, icons } from "@/components/Symbol";
import { Screen } from "@/components/ui";
import { space } from "@/constants/theme";
import { makeStyles, useColors, useTypeScale } from "@/theme";

// Short answers, one open at a time.
export default function HelpScreen() {
  const styles = useStyles();
  const colors = useColors();
  const ts = useTypeScale();
  const [open, setOpen] = useState<number | null>(0);
  return (
    <Screen>
      <NavHeader title="Help" />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        <GroupedCard>
          {FAQ.map((f, i) => {
            const on = open === i;
            const icon = on ? icons.collapse : icons.expand;
            return (
              <View key={f.q} style={i < FAQ.length - 1 && styles.divider}>
                <Pressable
                  style={({ pressed }) => [styles.question, pressed && styles.pressed]}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: on }}
                  testID={`help-${i}`}
                  onPress={() => setOpen(on ? null : i)}
                >
                  <Text style={[ts.rowTitle, styles.flex]}>{f.q}</Text>
                  <AppSymbol name={icon} fallback={icon.fallback} size={20} tintColor={colors.textDim} />
                </Pressable>
                {on && (
                  <Animated.Text entering={FadeIn.duration(150)} style={[ts.rowSub, styles.answer]}>
                    {f.a}
                  </Animated.Text>
                )}
              </View>
            );
          })}
        </GroupedCard>
        <GroupLabel title="More" />
        <GroupedCard>
          <ListRow
            plainIcon
            icon={icons.source}
            title="Source code"
            sub="github.com/chrisdco/buds"
            chevron
            onPress={() => void Linking.openURL("https://github.com/chrisdco/buds").catch(() => {})}
          />
        </GroupedCard>
      </ScrollView>
    </Screen>
  );
}

const FAQ = [
  { q: "How does it work?", a: "Create a room, share the code, and see each other move on one live map. Leave anytime." },
  { q: "Who sees my location?", a: "Only members of rooms you join, only while you share." },
  { q: "Does it drain battery?", a: "Sharing with the app open uses little. Sharing with the screen off uses more, and you can turn it off per trip." },
  { q: "Do I need an account?", a: "No. Your identity is anonymous to this phone." },
];

const useStyles = makeStyles((colors) => ({
  scroll: { paddingTop: space.sm, paddingBottom: space.xl },
  flex: { flex: 1 },
  pressed: { opacity: 0.7 },
  question: { flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: 56 },
  answer: { paddingBottom: space.md },
  divider: { borderBottomWidth: 1, borderBottomColor: colors.border },
}));
