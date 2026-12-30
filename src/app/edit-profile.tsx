import { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";

import { GroupLabel, NavHeader } from "@/components/layout";
import { PEEP_COUNT, PeepAvatar, peepIndexFor } from "@/components/PeepAvatar";
import { Button, Screen, TextField } from "@/components/ui";
import { space } from "@/constants/theme";

import { InitialFace } from "@/features/faces/BudFace";
import { choosePhoto } from "@/features/faces/myFace";
import { SelfFace } from "@/features/profile/SelfFace";
import { useSessionStore } from "@/stores/sessionStore";
import { showNotice } from "@/stores/uiStore";
import { makeStyles, useTypeScale } from "@/theme";

// Your name and face. Both save as you go (nothing to lose by leaving), and
// the top shows the result. A photo comes first, a drawn face or your
// initial is the other choice; people on your trips see whichever you pick.
export default function EditProfileScreen() {
  const styles = useStyles();
  const ts = useTypeScale();
  const name = useSessionStore((s) => s.displayName);
  const deviceId = useSessionStore((s) => s.deviceId);
  const avatar = useSessionStore((s) => s.avatar);
  const setAvatar = useSessionStore((s) => s.setAvatar);
  const userId = useSessionStore((s) => s.userId);
  const face = avatar ?? peepIndexFor(userId ?? deviceId);
  const [choosing, setChoosing] = useState(false);

  const choose = async () => {
    if (choosing) return;
    setChoosing(true);
    const res = await choosePhoto();
    setChoosing(false);
    if (res === "failed") void showNotice("Couldn't use that photo", "Try another one, or open it in your gallery first.");
  };

  return (
    <Screen>
      <NavHeader title="Edit profile" />
      <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scroll}>
        <View style={styles.hero}>
          <SelfFace size={96} />
          <Text style={[ts.display, styles.name]} numberOfLines={1}>
            {name.trim() || "Your name"}
          </Text>
          <View style={styles.photoRow}>
            <Button
              label={avatar === "photo" ? "Change photo" : "Choose a photo"}
              variant="ghost"
              size="compact"
              busy={choosing}
              onPress={() => void choose()}
              testID="profile-photo"
            />
            {avatar === "photo" && (
              <Button label="Remove" variant="ghost" size="compact" onPress={() => setAvatar(null)} testID="profile-photo-remove" />
            )}
          </View>
          <Text style={ts.meta}>People on your trips see this, on the map too.</Text>
        </View>

        <GroupLabel title="Name" />
        <TextField
          value={name}
          onChangeText={(t) => useSessionStore.getState().setDisplayName(t)}
          placeholder="Your name"
          maxLength={24}
          autoCapitalize="words"
          autoComplete="name-given"
          returnKeyType="done"
          accessibilityLabel="Your name"
          testID="profile-name"
        />
        <Text style={[ts.meta, styles.hint]}>Buds see your name and your ring color on trips.</Text>

        <GroupLabel title="Or pick a face" />
        <View style={styles.faces} accessibilityRole="radiogroup">
          {Array.from({ length: PEEP_COUNT }, (_, i) => (
            <FaceOption
              key={i}
              selected={face === i}
              label={`Face ${i + 1}`}
              testID={`profile-avatar-pick-${i}`}
              onPress={() => setAvatar(i)}
            >
              <PeepAvatar seed="pick" face={i} size={FACE} />
            </FaceOption>
          ))}
          <FaceOption
            selected={face === "initial"}
            label="Your initial"
            testID="profile-avatar-initial"
            onPress={() => setAvatar("initial")}
          >
            <InitialFace name={name} size={FACE} />
          </FaceOption>
        </View>
      </ScrollView>
    </Screen>
  );
}

function FaceOption({
  selected,
  label,
  testID,
  onPress,
  children,
}: {
  selected: boolean;
  label: string;
  testID: string;
  onPress: () => void;
  children: React.ReactNode;
}) {
  const styles = useStyles();
  return (
    <View style={styles.cell}>
      <Pressable
        // Border always there (transparent when idle) so picking never shifts the grid.
        style={({ pressed }) => [styles.pick, selected && styles.pickOn, pressed && styles.pressed]}
        accessibilityRole="radio"
        accessibilityLabel={label}
        accessibilityState={{ checked: selected }}
        testID={testID}
        onPress={onPress}
      >
        {children}
      </Pressable>
    </View>
  );
}

const FACE = 60;

const useStyles = makeStyles((colors) => ({
  scroll: { paddingBottom: space.xl },
  hero: { alignItems: "center", marginTop: space.sm },
  name: { marginTop: space.sm },
  photoRow: { flexDirection: "row", gap: space.sm, marginTop: space.md, marginBottom: space.sm },
  hint: { marginTop: space.sm, marginLeft: space.xs },
  // Two even rows of four: seven faces and your initial.
  faces: { flexDirection: "row", flexWrap: "wrap", rowGap: space.sm },
  cell: { width: "25%", alignItems: "center" },
  pick: { padding: 3, borderRadius: FACE, borderWidth: 2, borderColor: "transparent" },
  pickOn: { borderColor: colors.text },
  pressed: { opacity: 0.75 },
}));
