import { Text, View } from "react-native";

import { PressScale } from "@/components/PressScale";
import { palettes, radius, space, type Scheme } from "@/constants/theme";

import { useThemeStore, type ThemePref } from "@/stores/themeStore";
import { makeStyles, useTypeScale } from "@/theme";

/** A little Buds screen in one theme, drawn from that theme's own colors. */
function Preview({ scheme }: { scheme: Scheme }) {
  const styles = useStyles();
  const c = palettes[scheme];
  return (
    <View style={[styles.preview, { backgroundColor: c.bg }]}>
      <View style={[styles.title, { backgroundColor: c.text }]} />
      <View style={[styles.card, { backgroundColor: c.surface }]}>
        <View style={[styles.line, { backgroundColor: c.textDim }]} />
      </View>
      <View style={[styles.card, { backgroundColor: c.surface }]}>
        <View style={[styles.line, { backgroundColor: c.textDim }]} />
      </View>
      <View style={[styles.button, { backgroundColor: c.primary }]} />
    </View>
  );
}

/** System / Light / Dark as three small screens; System shows half of each. */
export function ThemePicker() {
  const styles = useStyles();
  const ts = useTypeScale();
  const pref = useThemeStore((s) => s.pref);
  return (
    <View style={styles.row} accessibilityRole="radiogroup">
      {OPTIONS.map((o) => {
        const on = o.value === pref;
        return (
          <PressScale
            key={o.value}
            style={styles.option}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            accessibilityLabel={o.a11y}
            testID={`profile-theme-${o.value}`}
            onPress={() => useThemeStore.getState().setPref(o.value)}
          >
            <View style={[styles.ring, on && styles.ringOn]}>
              <View style={styles.frame}>
                {o.value === "system" ? (
                  <>
                    <Preview scheme="light" />
                    <View style={styles.half}>
                      <View style={styles.halfInner}>
                        <Preview scheme="dark" />
                      </View>
                    </View>
                  </>
                ) : (
                  <Preview scheme={o.value} />
                )}
              </View>
            </View>
            <Text style={[ts.meta, on && styles.labelOn]}>{o.label}</Text>
          </PressScale>
        );
      })}
    </View>
  );
}

const OPTIONS: { value: ThemePref; label: string; a11y: string }[] = [
  { value: "system", label: "System", a11y: "Same as your phone" },
  { value: "light", label: "Light", a11y: "Light" },
  { value: "dark", label: "Dark", a11y: "Dark" },
];

const HEIGHT = 132;

const useStyles = makeStyles((colors) => ({
  row: { flexDirection: "row", gap: space.sm },
  option: { flex: 1, alignItems: "center", gap: space.sm },
  // Always 2px so picking never shifts the row.
  ring: { alignSelf: "stretch", padding: 3, borderRadius: radius.lg + 5, borderWidth: 2, borderColor: "transparent" },
  ringOn: { borderColor: colors.text },
  frame: {
    height: HEIGHT,
    borderRadius: radius.lg,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: colors.border,
  },
  // The right half: a clipped window onto a full-width dark screen.
  half: { position: "absolute", top: 0, bottom: 0, right: 0, width: "50%", overflow: "hidden" },
  halfInner: { position: "absolute", top: 0, bottom: 0, right: 0, width: "200%" },
  preview: { flex: 1, padding: 10, gap: 6 },
  title: { width: "55%", height: 7, borderRadius: 4, marginTop: 4, marginBottom: 2 },
  card: { height: 24, borderRadius: 6, justifyContent: "center", paddingHorizontal: 7 },
  line: { width: "50%", height: 4, borderRadius: 2 },
  button: { height: 18, borderRadius: 6, marginTop: "auto" },
  labelOn: { color: colors.text },
}));
