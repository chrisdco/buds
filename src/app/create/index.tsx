import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { Pressable, ScrollView, Text, View } from "react-native";

import { fitWidth } from "@/components/illustrations/scene";
import { NavHeader } from "@/components/layout";
import { AppSymbol, icons } from "@/components/Symbol";
import { Screen } from "@/components/ui";
import { radius, space } from "@/constants/theme";
import { GoTogether } from "@/features/create/GoTogether";
import { CREATE_FLOWS, createHref, type CreateFlow } from "@/features/create/flows";
import { parseCreateParams } from "@/lib/tripPresets";
import { makeStyles, useColors, useTypeScale } from "@/theme";

// "What's the plan?": the one place every trip type is listed. Picking one
// opens that type's own screen (its own questions), never a form with a
// mode switch. Old /create?mode=… links land on the right screen.
export default function CreateChooser() {
  const styles = useStyles();
  const ts = useTypeScale();
  const router = useRouter();
  const raw = useLocalSearchParams<Record<string, string>>();
  if (typeof raw.mode === "string" && raw.mode) return <Redirect href={createHref(raw)} />;
  // The place is already picked: only "how" is left to ask.
  const place = parseCreateParams(raw).dest?.label;
  if (place) return <GoTogether place={place} />;

  return (
    <Screen>
      <NavHeader title="New trip" />
      <ScrollView showsVerticalScrollIndicator={false}>
        <Text style={[ts.section, styles.title]} accessibilityRole="header">
          {"What's the plan?"}
        </Text>
        {CREATE_FLOWS.map((f) => (
          <FlowRow
            key={f.slug}
            flow={f}
            // Straight to the flow's own screen: two flows can share a mode.
            onPress={() => router.push({ pathname: `/create/${f.slug}` as never, params: raw })}
          />
        ))}
      </ScrollView>
    </Screen>
  );
}

const ART = 64;

function FlowRow({ flow, onPress }: { flow: CreateFlow; onPress: () => void }) {
  const styles = useStyles();
  const colors = useColors();
  const ts = useTypeScale();
  const Art = flow.art;
  return (
    <Pressable
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`${flow.title}. ${flow.blurb}`}
      testID={`create-mode-${flow.kind ?? flow.mode}`}
      onPress={onPress}
    >
      <View style={styles.art}>
        <Art width={fitWidth(Art, ART * 0.8, ART * 0.8)} />
      </View>
      <View style={styles.body}>
        <Text style={ts.rowTitle}>{flow.title}</Text>
        <Text style={ts.rowSub}>{flow.blurb}</Text>
      </View>
      <AppSymbol name={icons.chevron} fallback={icons.chevron.fallback} size={22} tintColor={colors.textDim} />
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => ({
  title: { marginTop: space.sm, marginBottom: space.md },
  row: { flexDirection: "row", alignItems: "center", gap: space.md, paddingVertical: space.sm + 4, minHeight: 88 },
  pressed: { opacity: 0.7 },
  art: {
    width: ART,
    height: ART,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  body: { flex: 1, gap: 2 },
}));
