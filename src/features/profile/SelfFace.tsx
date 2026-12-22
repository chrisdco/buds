import { Text, View } from "react-native";

import { PeepAvatar } from "@/components/PeepAvatar";
import { fontFamily } from "@/constants/fonts";
import { colorForUser } from "@/constants/theme";
import { useSessionStore } from "@/stores/sessionStore";
import { makeStyles } from "@/theme";

/** The letter shown when you pick your initial instead of a face. */
export function InitialFace({ size }: { size: number }) {
  const styles = useStyles();
  const name = useSessionStore((s) => s.displayName);
  return (
    <View style={[styles.initial, { width: size, height: size, borderRadius: size / 2 }]}>
      <Text style={[styles.initialText, { fontSize: size * 0.4 }]} allowFontScaling={false}>
        {(name.trim().slice(0, 1) || "?").toUpperCase()}
      </Text>
    </View>
  );
}

/** You, ringed in the color your buds see on the map (same shape as a bud's page). */
export function SelfFace({ size }: { size: number }) {
  const styles = useStyles();
  const avatar = useSessionStore((s) => s.avatar);
  const deviceId = useSessionStore((s) => s.deviceId);
  const userId = useSessionStore((s) => s.userId);
  return (
    <View style={[styles.ring, { borderRadius: size }, userId != null && { borderColor: colorForUser(userId) }]}>
      {avatar === "initial" ? (
        <InitialFace size={size} />
      ) : (
        <PeepAvatar seed={deviceId || "you"} face={avatar ?? undefined} size={size} />
      )}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  ring: { borderWidth: 3, borderColor: colors.border, padding: 3 },
  initial: { backgroundColor: colors.surfaceAlt, alignItems: "center", justifyContent: "center" },
  initialText: { color: colors.text, fontFamily: fontFamily.bold },
}));
