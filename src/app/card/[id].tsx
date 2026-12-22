import { useLocalSearchParams, useRouter } from "expo-router";
import * as Sharing from "expo-sharing";
import { useEffect, useRef, useState, type ComponentRef } from "react";
import { Image, ScrollView, Share, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import Animated, { FadeInDown, LinearTransition } from "react-native-reanimated";
import { captureRef, releaseCapture } from "react-native-view-shot";

import { NavHeader, StickyFooter } from "@/components/layout";
import { PressScale } from "@/components/PressScale";
import { AppSymbol, icons } from "@/components/Symbol";
import { Button, Screen } from "@/components/ui";
import { radius, space } from "@/constants/theme";
import { fetchFull } from "@/features/photos/io";
import { RecapCard } from "@/features/photos/RecapCard";
import { cardLine } from "@/features/photos/recapShape";
import { recapShareText, recapStats } from "@/lib/tripRecap";
import { getTrack, type TripTrack } from "@/lib/tripTrack";
import { usePhotosStore } from "@/stores/photosStore";
import { useRecentsStore } from "@/stores/recentsStore";
import { useSessionStore } from "@/stores/sessionStore";
import { showNotice } from "@/stores/uiStore";
import { makeStyles, useColors, useTypeScale } from "@/theme";

// The recap as one picture, made on the phone: nothing is uploaded to make
// it. Tap photos to choose which three go on it.
const MAX = 3;
const SCREEN_PAD = 20;
/** Sharing waits this long for the photos to be on the card. */
const DRAW_WAIT_MS = 5_000;

export default function CardScreen() {
  const styles = useStyles();
  const colors = useColors();
  const ts = useTypeScale();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { id: rawId } = useLocalSearchParams<{ id: string }>();
  const id = Array.isArray(rawId) ? (rawId[0] ?? "") : (rawId ?? "");
  const trip = useRecentsStore((s) => s.recents?.find((r) => r.id === id));
  const units = useSessionStore((s) => s.units);
  const album = usePhotosStore((s) => s.albums[id]);
  const thumbs = usePhotosStore((s) => s.thumbs);
  const [track, setTrack] = useState<TripTrack | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [chosen, setChosen] = useState<string[] | null>(null);
  const [full, setFull] = useState<Record<string, string>>({});
  const [sharing, setSharing] = useState(false);
  const card = useRef<ComponentRef<typeof View>>(null);
  const drawn = useRef(new Set<string>());
  /** Big copies that came, or won't. */
  const settled = useRef(new Set<string>());
  const onCard = useRef<{ id: string; uri: string }[]>([]);

  useEffect(() => {
    let live = true;
    void Promise.all([getTrack(id), usePhotosStore.getState().hydrate()]).then(([t]) => {
      if (!live) return;
      setTrack(t);
      setLoaded(true);
    });
    return () => {
      live = false;
    };
  }, [id]);

  const have = (album?.photos ?? []).filter((p) => thumbs[p.id]).map((p) => p.id);
  const picked = (chosen ?? have.slice(0, MAX)).filter((x) => have.includes(x));
  const pickedKey = picked.join();

  // The small copies are fine on screen; the picture deserves the big ones.
  useEffect(() => {
    let live = true;
    for (const photoId of pickedKey.split(",").filter(Boolean)) {
      void fetchFull(id, photoId).then((uri) => {
        if (!uri) settled.current.add(photoId);
        if (live && uri) setFull((f) => (f[photoId] === uri ? f : { ...f, [photoId]: uri }));
      });
    }
    return () => {
      live = false;
    };
  }, [id, pickedKey]);

  const photos = picked.map((x) => ({ id: x, uri: full[x] ?? thumbs[x] }));
  useEffect(() => {
    onCard.current = photos;
    for (const p of photos) if (full[p.id]) settled.current.add(p.id);
  });
  const photosDrawn = async () => {
    const isDrawn = () => onCard.current.every((p) => drawn.current.has(p.uri));
    const until = Date.now() + DRAW_WAIT_MS;
    while (Date.now() < until && !(isDrawn() && onCard.current.every((p) => settled.current.has(p.id)))) {
      await new Promise((r) => setTimeout(r, 60));
    }
    // Loaded isn't painted yet.
    await new Promise((r) => setTimeout(r, 60));
    // Small copies do, if the big ones are slow. Holes don't.
    return isDrawn();
  };

  const toggle = (photoId: string) =>
    // A fourth takes the oldest one's place.
    setChosen(picked.includes(photoId) ? picked.filter((x) => x !== photoId) : [...picked, photoId].slice(-MAX));

  if (!trip) {
    return (
      <Screen>
        <NavHeader />
        <View style={styles.center}>
          <Text style={ts.section}>Trip not found</Text>
        </View>
      </Screen>
    );
  }

  const stats = recapStats(trip, track);
  const at = trip.endedAtMs ?? trip.lastAtMs;
  const when = at != null ? new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" }) : null;
  const asText = () => void Share.share({ message: recapShareText(trip, stats, units) }).catch(() => {});

  const share = async () => {
    if (sharing) return;
    setSharing(true);
    let uri: string | null = null;
    try {
      if (!(await photosDrawn())) {
        void showNotice("The photos are still loading", "Give them a moment and try again.");
        return;
      }
      uri = await captureRef(card, { format: "jpg", quality: 0.95, result: "tmpfile", fileName: "buds-trip-" });
      await Sharing.shareAsync(uri, { mimeType: "image/jpeg", dialogTitle: trip.name });
    } catch {
      void showNotice("Couldn't make the picture", "You can still share it as text.");
    } finally {
      setSharing(false);
      // The app it went to may still be reading it.
      const made = uri;
      if (made) setTimeout(() => releaseCapture(made), 60_000);
    }
  };

  return (
    <Screen>
      <NavHeader title="Share recap" onBack={() => (router.canGoBack() ? router.back() : router.replace("/"))} testID="recap-card" />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        {loaded ? (
          <Animated.View entering={FadeInDown.duration(280)} layout={LinearTransition.duration(200)} style={styles.frame}>
            <RecapCard
              ref={card}
              width={Math.min(width - SCREEN_PAD * 2, 380)}
              title={trip.name}
              line={cardLine(stats, units)}
              when={when}
              photos={photos}
              onDrawn={(u) => drawn.current.add(u)}
              track={track?.pts ?? null}
            />
          </Animated.View>
        ) : null}

        {have.length > 0 ? (
          <>
            <Text style={[ts.meta, styles.pickLabel]}>{`Pick up to ${MAX}`}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.picks} style={styles.picksBleed}>
              {have.map((photoId, i) => {
                const on = picked.includes(photoId);
                return (
                  <PressScale
                    key={photoId}
                    onPress={() => toggle(photoId)}
                    style={[styles.pick, on && styles.pickOn]}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on }}
                    accessibilityLabel={`Photo ${i + 1}`}
                    testID={`card-pick-${i}`}
                  >
                    <Image source={{ uri: thumbs[photoId] }} style={StyleSheet.absoluteFill} resizeMode="cover" />
                    {on ? (
                      <View style={styles.tick}>
                        <AppSymbol name={icons.check} fallback={icons.check.fallback} size={14} tintColor={colors.onPrimary} />
                      </View>
                    ) : null}
                  </PressScale>
                );
              })}
            </ScrollView>
          </>
        ) : null}
      </ScrollView>
      <StickyFooter>
        <View style={styles.actions}>
          <View style={styles.action}>
            <Button label="As text" variant="ghost" testID="card-as-text" onPress={asText} />
          </View>
          <View style={styles.action}>
            <Button label="Share card" busy={sharing} disabled={!loaded} testID="card-share" onPress={() => void share()} />
          </View>
        </View>
      </StickyFooter>
    </Screen>
  );
}

const useStyles = makeStyles((colors) => ({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  scroll: { paddingBottom: space.lg, alignItems: "center" },
  frame: { borderRadius: 20, overflow: "hidden", marginTop: space.sm },
  pickLabel: { alignSelf: "flex-start", marginTop: space.lg, marginBottom: space.sm },
  picksBleed: { alignSelf: "stretch", marginHorizontal: -SCREEN_PAD },
  picks: { gap: space.sm, paddingHorizontal: SCREEN_PAD },
  pick: { width: 68, height: 68, borderRadius: radius.md, overflow: "hidden", borderWidth: 2, borderColor: "transparent", backgroundColor: colors.surface },
  pickOn: { borderColor: colors.text },
  tick: {
    position: "absolute",
    right: 4,
    top: 4,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  actions: { flexDirection: "row", gap: space.sm },
  action: { flex: 1 },
}));
