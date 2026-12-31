import { useRouter } from "expo-router";
import { useEffect } from "react";
import { AppState, Pressable } from "react-native";

import { GroupedCard, ListRow } from "@/components/layout";
import { BudFace } from "@/features/faces/BudFace";
import { AppSymbol, icons } from "@/components/Symbol";
import { space } from "@/constants/theme";
import { useBudsStore } from "@/stores/budsStore";
import { useColors } from "@/theme";

// Invites from buds (docs/product-plan.md, stage 2): someone who added you
// as a bud asked you into their room. Join goes through the normal join
// flow; the cross forgets the invite.
export function InvitesCard() {
  const router = useRouter();
  const colors = useColors();
  const invites = useBudsStore((s) => s.invites);
  // Back from the background (a bud just said "I invited you"): look again.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void useBudsStore.getState().refreshInvites();
    });
    return () => sub.remove();
  }, []);
  if (invites.length === 0) return null;
  return (
    <GroupedCard style={{ marginTop: space.md }}>
      {invites.map((inv, i) => (
        <ListRow
          key={inv.id}
          leading={<BudFace userId={inv.from_id} name={inv.from_name} size={36} />}
          title={`${inv.from_name.split(" ")[0]} invited you`}
          sub={inv.room_name}
          value={inv.mode === "solo" ? "Watch" : "Join"}
          testID={`home-invite-${inv.code}`}
          a11yHint={inv.mode === "solo" ? "Shows you where they are" : "Joins their trip"}
          onPress={() => router.push(inv.mode === "solo" ? `/join/${inv.code}?watch=1` : `/join/${inv.code}`)}
          trailing={
            <Pressable
              onPress={() => void useBudsStore.getState().dismiss(inv.id)}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel={`Dismiss the invite from ${inv.from_name}`}
              testID={`home-invite-dismiss-${inv.code}`}
            >
              <AppSymbol name={icons.close} fallback={icons.close.fallback} size={18} tintColor={colors.textDim} />
            </Pressable>
          }
          divider={i < invites.length - 1}
        />
      ))}
    </GroupedCard>
  );
}
