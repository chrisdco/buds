import { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";

import { PeepAvatar } from "@/components/PeepAvatar";
import { space } from "@/constants/theme";
import { inviteErrorText, useBudsStore } from "@/stores/budsStore";
import { useMembersStore } from "@/stores/membersStore";
import { makeStyles, useTypeScale } from "@/theme";

// "Invite buds straight from the list" (docs/product-plan.md, stage 2): your
// saved buds who aren't in the room yet, one tap each. The invite lands on
// their Home screen in Buds.

type Sent = Record<string, "busy" | "sent">;

export function BudInviteStrip({ roomId }: { roomId: string }) {
  const styles = useStyles();
  const ts = useTypeScale();
  const buds = useBudsStore((s) => s.buds);
  const members = useMembersStore((s) => s.members);
  const [sent, setSent] = useState<Sent>({});
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void useBudsStore.getState().refreshBuds();
  }, []);

  const outside = (buds ?? []).filter((b) => !members[b.user_id]);
  if (outside.length === 0) return null;

  const invite = async (userId: string) => {
    if (sent[userId]) return;
    setSent((s) => ({ ...s, [userId]: "busy" }));
    setError(null);
    const err = await useBudsStore.getState().invite(roomId, userId);
    setSent((s) => {
      const { [userId]: _drop, ...rest } = s;
      return err ? rest : { ...rest, [userId]: "sent" };
    });
    if (err) setError(inviteErrorText(err));
  };

  return (
    <View style={styles.wrap} testID="bud-invite-strip">
      <Text style={ts.meta}>{error ?? "Or invite your buds in Buds"}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {outside.map((b) => {
          const state = sent[b.user_id];
          return (
            <Pressable
              key={b.user_id}
              onPress={() => void invite(b.user_id)}
              accessibilityRole="button"
              accessibilityLabel={state === "sent" ? `${b.name} invited` : `Invite ${b.name}`}
              testID={`bud-invite-${b.user_id}`}
              style={({ pressed }) => [styles.chip, pressed && styles.pressed]}
            >
              <PeepAvatar seed={b.user_id} size={44} />
              <Text style={ts.meta} numberOfLines={1}>
                {b.name.split(" ")[0]}
              </Text>
              <Text style={[ts.meta, styles.action]}>{state === "sent" ? "Sent" : state === "busy" ? "…" : "Invite"}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  wrap: { gap: space.sm, marginTop: space.sm },
  row: { gap: space.md, paddingRight: space.md },
  chip: { alignItems: "center", width: 64, gap: 2 },
  pressed: { opacity: 0.6 },
  action: { color: colors.text, fontWeight: "600" },
}));
