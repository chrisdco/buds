import { Pressable, ScrollView, Text, View } from "react-native";

import { GroupLabel, NavHeader } from "@/components/layout";
import { PEEP_COUNT, PeepAvatar, peepIndexFor } from "@/components/PeepAvatar";
import { Screen, TextField } from "@/components/ui";
import { space } from "@/constants/theme";

import { InitialFace, SelfFace } from "@/features/profile/SelfFace";
import { useSessionStore } from "@/stores/sessionStore";
import { makeStyles, useTypeScale } from "@/theme";

// Your name and face. Both save as you go (nothing to lose by leaving), and
// the top shows the result. The face is this phone's only: buds see one
// picked from your id, so the screen says so instead of implying otherwise.
export default function EditProfileScreen() {
  const styles = useStyles();
  const ts = useTypeScale();
  const name = useSessionStore((s) => s.displayName);
  const deviceId = useSessionStore((s) => s.deviceId);
  const avatar = useSessionStore((s) => s.avatar);
  const setAvatar = useSessionStore((s) => s.setAvatar);
  const face = avatar ?? peepIndexFor(deviceId || "you");

  return (
    <Screen>
      <NavHeader title="Edit profile" />
      <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scroll}>
        <View style={styles.hero}>
          <SelfFace size={96} />
          <Text style={[ts.display, styles.name]} numberOfLines={1}>
            {name.trim() || "Your name"}
          </Text>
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
        <Text style={[ts.meta, styles.hint]}>Buds see your name and your ring color in rooms.</Text>

        <GroupLabel title="Face" />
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
            <InitialFace size={FACE} />
          </FaceOption>
        </View>
        <Text style={[ts.meta, styles.hint]}>Your face shows on this phone only.</Text>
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
  hint: { marginTop: space.sm, marginLeft: space.xs },
  // Two even rows of four: seven faces and your initial.
  faces: { flexDirection: "row", flexWrap: "wrap", rowGap: space.sm },
  cell: { width: "25%", alignItems: "center" },
  pick: { padding: 3, borderRadius: FACE, borderWidth: 2, borderColor: "transparent" },
  pickOn: { borderColor: colors.text },
  pressed: { opacity: 0.75 },
}));
