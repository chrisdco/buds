import { Pressable, Text, View } from "react-native";

import { radius } from "@/constants/theme";
import { fontFamily } from "@/constants/fonts";
import { makeStyles } from "@/theme";

// Regroup stop banner (docs/next-features.md §2): "Regroup at Shell, NH48 ·
// 2 of 5 there". Everyone sees it while a stop is set; the host or Convoy
// leader also gets Continue, which clears the stop so routes go back to the
// destination. When everyone's there it says so.
export function RegroupBanner({
  top,
  label,
  here,
  total,
  meHere,
  canContinue,
  onNavigate,
  onContinue,
}: {
  top: number;
  label: string;
  here: number;
  total: number;
  /** I'm within the stop's radius: "At the stop" instead of Navigate. */
  meHere: boolean;
  canContinue: boolean;
  onNavigate: (() => void) | null;
  onContinue: () => void;
}) {
  const styles = useStyles();
  const everyone = total > 0 && here >= total;
  const count = total > 1 ? (everyone ? "Everyone's here" : `${here} of ${total} there`) : null;
  return (
    <View
      style={[styles.banner, { top }]}
      accessibilityLiveRegion="polite"
      testID="regroup-banner"
    >
      <View style={styles.textCol}>
        <Text style={styles.title} numberOfLines={1}>
          Regroup at {label}
        </Text>
        <Text style={styles.sub} numberOfLines={1}>
          {[meHere ? "You're at the stop" : null, count].filter(Boolean).join(" · ") || "Everyone heads here first"}
        </Text>
      </View>
      {!meHere && onNavigate && (
        <Pressable
          style={styles.btn}
          accessibilityRole="button"
          accessibilityLabel={`Navigate to ${label}`}
          testID="regroup-navigate"
          onPress={onNavigate}
        >
          <Text style={styles.btnText}>Navigate</Text>
        </Pressable>
      )}
      {canContinue && (
        <Pressable
          style={[styles.btn, everyone && styles.btnPrimary]}
          accessibilityRole="button"
          accessibilityLabel="Continue to the destination"
          testID="regroup-continue"
          onPress={onContinue}
        >
          <Text style={[styles.btnText, everyone && styles.btnPrimaryText]}>Continue</Text>
        </Pressable>
      )}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  banner: {
    position: "absolute",
    alignSelf: "center",
    maxWidth: "92%",
    minWidth: "60%",
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: colors.floating,
    borderColor: colors.accent,
    borderWidth: 1,
    borderRadius: radius.lg,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  textCol: { flexShrink: 1, flexGrow: 1 },
  title: { color: colors.text, fontFamily: fontFamily.bold, fontSize: 14 },
  sub: { color: colors.textDim, fontFamily: fontFamily.medium, fontSize: 12 },
  btn: {
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  btnText: { color: colors.text, fontFamily: fontFamily.semiBold, fontSize: 12 },
  btnPrimary: { backgroundColor: colors.primary, borderColor: colors.primary },
  btnPrimaryText: { color: colors.onPrimary },
}));
