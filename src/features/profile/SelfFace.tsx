import { View } from "react-native";

import { colorForUser } from "@/constants/theme";
import { BudFace } from "@/features/faces/BudFace";
import { useSessionStore } from "@/stores/sessionStore";
import { makeStyles } from "@/theme";

/** You, ringed in the color your buds see on the map (same shape as a bud's page). */
export function SelfFace({ size }: { size: number }) {
  const styles = useStyles();
  const name = useSessionStore((s) => s.displayName);
  const deviceId = useSessionStore((s) => s.deviceId);
  const userId = useSessionStore((s) => s.userId);
  return (
    <View style={[styles.ring, { borderRadius: size }, userId != null && { borderColor: colorForUser(userId) }]}>
      <BudFace me userId={userId ?? deviceId} name={name} size={size} />
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  ring: { borderWidth: 3, borderColor: colors.border, padding: 3 },
}));
