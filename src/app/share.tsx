import { useRouter } from "expo-router";
import { clearSharedPayloads, getSharedPayloads } from "expo-sharing";
import { useEffect, useState } from "react";
import { Text, View } from "react-native";

import { Button, LoadingView, Screen, Title } from "@/components/ui";
import { createHref } from "@/features/create/flows";
import { placeCreateParams } from "@/lib/tripPresets";
import { resolveSharedPlace } from "@/services/places/shared";
import { makeStyles, useTypeScale } from "@/theme";

// Share a place from Google Maps into Buds (Android share sheet): it opens a
// Meet up there, ready to create. +native-intent.ts sends shares here.
export default function ShareScreen() {
  const styles = useStyles();
  const ts = useTypeScale();
  const router = useRouter();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    void (async () => {
      const text = getSharedPayloads().find((p) => p.value)?.value ?? "";
      const target = text ? await resolveSharedPlace(text) : null;
      if (!live) return;
      clearSharedPayloads();
      if (target?.kind === "pin") router.replace(createHref(placeCreateParams(target)));
      else if (target) router.replace({ pathname: "/search", params: { q: target.query } });
      else setFailed(true);
    })();
    return () => {
      live = false;
    };
  }, [router]);

  if (!failed) {
    return (
      <Screen>
        <LoadingView label="Finding the place…" testID="share-loading" />
      </Screen>
    );
  }
  return (
    <Screen>
      <View style={styles.center} testID="share-failed">
        <Title>Couldn&apos;t find that place</Title>
        <Text style={ts.body}>Buds takes places shared from Google Maps. You can also search for it here.</Text>
        <Button label="Search" onPress={() => router.replace("/search")} testID="share-search" />
        <Button label="Go to Home" variant="ghost" onPress={() => router.replace("/")} testID="share-home" />
      </View>
    </Screen>
  );
}

const useStyles = makeStyles(() => ({
  center: { flex: 1, justifyContent: "center", gap: 8 },
}));
