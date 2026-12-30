import { useEffect } from "react";
import { Image, Text, View } from "react-native";

import { PeepAvatar } from "@/components/PeepAvatar";
import { fontFamily } from "@/constants/fonts";
import { useFacesStore } from "@/stores/facesStore";
import { useSessionStore } from "@/stores/sessionStore";
import { makeStyles } from "@/theme";

/** The first letter of a name, for people who picked that over a face. */
export function InitialFace({ name, size }: { name: string; size: number }) {
  const styles = useStyles();
  return (
    <View style={[styles.initial, { width: size, height: size, borderRadius: size / 2 }]}>
      <Text style={[styles.initialText, { fontSize: size * 0.4 }]} allowFontScaling={false}>
        {(name.trim().slice(0, 1) || "?").toUpperCase()}
      </Text>
    </View>
  );
}

/**
 * Someone's face, the same one everywhere: their photo, the face or initial
 * they picked, or the one their id gives. Yours comes from this phone, so a
 * change shows at once.
 */
export function BudFace({ userId, name, size, me }: { userId: string; name: string; size: number; /** You, even before there is an id. */ me?: boolean }) {
  const styles = useStyles();
  const isMe = useSessionStore((s) => me || s.userId === userId);
  const myAvatar = useSessionStore((s) => (isMe ? s.avatar : null));
  const myPhoto = useSessionStore((s) => (isMe ? s.photo : null));
  const theirs = useFacesStore((s) => (isMe ? undefined : s.faces[userId]));
  useEffect(() => {
    if (!isMe) useFacesStore.getState().need(userId);
  }, [isMe, userId]);

  const face = isMe ? myAvatar : theirs?.face;
  const photo = isMe ? myPhoto : theirs?.photo;
  if (face === "photo" && photo) {
    return (
      <Image
        source={{ uri: photo }}
        style={[styles.photo, { width: size, height: size, borderRadius: size / 2 }]}
        fadeDuration={0}
        accessible={false}
        testID={`photo-${userId}`}
      />
    );
  }
  if (face === "initial") return <InitialFace name={name} size={size} />;
  return <PeepAvatar seed={userId} face={typeof face === "number" ? face : undefined} size={size} />;
}

const useStyles = makeStyles((colors) => ({
  photo: { backgroundColor: colors.surfaceAlt },
  initial: { backgroundColor: colors.surfaceAlt, alignItems: "center", justifyContent: "center" },
  initialText: { color: colors.text, fontFamily: fontFamily.bold },
}));
