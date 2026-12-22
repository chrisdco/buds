import * as Haptics from "expo-haptics";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useRef, useState, type ComponentRef } from "react";
import { AppState, RefreshControl, ScrollView, Text, View, useWindowDimensions } from "react-native";
import Animated, { FadeIn, FadeOut, LinearTransition } from "react-native-reanimated";

import { NavHeader, StickyFooter } from "@/components/layout";
import { Pair } from "@/components/Pair";
import { AppSymbol, icons } from "@/components/Symbol";
import { Button, Screen } from "@/components/ui";
import { radius, space } from "@/constants/theme";
import { countLabel, dayLabel, isOpen } from "@/features/photos/album";
import { fetchFull, saveToGallery } from "@/features/photos/io";
import { PhotoCell } from "@/features/photos/PhotoCell";
import { PhotoViewer, type Rect } from "@/features/photos/PhotoViewer";
import { useAddPhotos } from "@/features/photos/useAddPhotos";
import { usePhotosStore } from "@/stores/photosStore";
import { useRecentsStore } from "@/stores/recentsStore";
import { useRoomStore } from "@/stores/roomStore";
import { useSessionStore } from "@/stores/sessionStore";
import { showNotice, useUiStore } from "@/stores/uiStore";
import { makeStyles, useColors, useTypeScale } from "@/theme";
import type { RpcError } from "@/types/contracts";

// A trip's shared album (docs/refs/mockups/trip-photos.html): everyone's
// photos in one grid, gone a week after the trip. Adding hands over to the
// store, so leaving this screen never stops an upload.
const COLUMNS = 3;
const GAP = 4;
/** Screen's own side padding (ui.tsx). */
const SCREEN_PAD = 20;
/** Someone else may be adding theirs right now. */
const REFRESH_MS = 15_000;

const WHY: Partial<Record<RpcError, string>> = {
  album_full: "This album is full, so some photos weren't added.",
  too_many_mine: "You've reached your 20, so some photos weren't added.",
  album_closed: "The album closed before these were sent.",
  not_uploaded: "Some photos couldn't be sent. Try adding them again.",
};

export default function AlbumScreen() {
  const styles = useStyles();
  const colors = useColors();
  const ts = useTypeScale();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { id: rawId } = useLocalSearchParams<{ id: string }>();
  const id = Array.isArray(rawId) ? (rawId[0] ?? "") : (rawId ?? "");

  const tripName = useRecentsStore((s) => s.recents?.find((r) => r.id === id)?.name);
  const roomName = useRoomStore((s) => (s.room && s.room.id === id ? s.room.name : undefined));
  const me = useSessionStore((s) => s.userId);
  const album = usePhotosStore((s) => s.albums[id]);
  const thumbs = usePhotosStore((s) => s.thumbs);
  const allPending = usePhotosStore((s) => s.pending);
  const preparing = usePhotosStore((s) => s.preparing[id] ?? 0);
  const problem = usePhotosStore((s) => s.problem[id]);
  const { add, picking } = useAddPhotos(id);

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [asked, setAsked] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [viewing, setViewing] = useState<{ id: string; from: Rect | null } | null>(null);
  const [saving, setSaving] = useState<{ done: number; total: number } | null>(null);
  const cells = useRef<Record<string, ComponentRef<typeof View> | null>>({});

  const load = useCallback(async () => {
    await usePhotosStore.getState().load(id);
    setNowMs(Date.now());
    setAsked(true);
  }, [id]);
  useFocusEffect(
    useCallback(() => {
      void load();
      const timer = setInterval(() => {
        if (AppState.currentState === "active") void load();
      }, REFRESH_MS);
      return () => clearInterval(timer);
    }, [load]),
  );

  const pending = allPending.filter((p) => p.roomId === id);
  const photos = album?.photos ?? [];
  const open = isOpen(album, nowMs);
  // First visit without signal: photos can still be picked, they wait.
  const canAdd = open || (!album && problem === "network");
  const waiting = pending.some((p) => p.state === "waiting");
  const theirs = photos.filter((p) => p.userId !== me);
  const unsaved = theirs.filter((p) => !album?.saved?.includes(p.id));
  const empty = photos.length === 0 && pending.length === 0 && preparing === 0;
  const shut = asked && !canAdd && empty;
  const cell = Math.floor((width - SCREEN_PAD * 2 - GAP * (COLUMNS - 1)) / COLUMNS);
  const why = problem ? WHY[problem] : undefined;

  const rectOf = (photoId: string): Promise<Rect | null> =>
    new Promise((resolve) => {
      const node = cells.current[photoId];
      if (!node) return resolve(null);
      // No answer: the photo still opens, it just fades in.
      setTimeout(() => resolve(null), 80);
      node.measureInWindow((x, y, w) => resolve(w > 0 ? { x, y, size: w } : null));
    });
  const view = async (photoId: string) => setViewing({ id: photoId, from: await rectOf(photoId) });

  const stopSending = async (photoId: string) => {
    usePhotosStore.getState().retry();
    const stop = await useUiStore.getState().requestConfirm({
      title: "Still on its way",
      body: "Photos wait for a signal and send themselves, even if you leave this page.",
      confirmLabel: "Don't send this one",
      cancelLabel: "Keep sending",
      destructive: true,
    });
    if (stop) usePhotosStore.getState().cancel(photoId);
  };

  const saveAll = async () => {
    if (saving) return;
    let done = 0;
    let missed = 0;
    setSaving({ done, total: unsaved.length });
    for (const p of unsaved) {
      const uri = await fetchFull(id, p.id);
      if (uri && (await saveToGallery(uri))) usePhotosStore.getState().markSaved(id, p.id);
      else missed += 1;
      done += 1;
      setSaving({ done, total: unsaved.length });
    }
    setSaving(null);
    if (missed === 0) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    else {
      const none = missed === unsaved.length;
      void showNotice(
        none ? "Couldn't save them" : `${missed} of ${unsaved.length} weren't saved`,
        `${none ? "" : "The rest are in your gallery. "}Check your signal and try again.`,
      );
    }
  };

  const back = () => (router.canGoBack() ? router.back() : router.replace("/"));
  const until = album?.untilMs != null ? dayLabel(album.untilMs) : null;
  const note = !album
    ? null
    : !open
      ? "The shared album has closed. These small copies stay on your phone."
      : until
        ? `Gone on ${until}. Save the ones you like.`
        : "Stays until a week after the trip ends.";

  return (
    <View style={styles.root}>
      <Screen>
        <NavHeader onBack={back} testID="album" />
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scroll}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              tintColor={colors.textDim}
              colors={[colors.onPrimary]}
              progressBackgroundColor={colors.primary}
              onRefresh={() => {
                setRefreshing(true);
                void load().finally(() => setRefreshing(false));
              }}
            />
          }
        >
          <Text style={ts.display} accessibilityRole="header" numberOfLines={2}>
            {tripName ?? roomName ?? "Trip photos"}
          </Text>
          {photos.length > 0 ? <Text style={[ts.rowSub, styles.count]}>{countLabel(photos)}</Text> : null}

          {shut ? (
            <View style={styles.empty} testID="album-shut">
              <Pair pose="over" size={56} />
              <Text style={ts.section}>{problem === "not_member" ? "Only for people on the trip" : "This album has closed"}</Text>
              <Text style={[ts.rowSub, styles.centered]}>
                {problem === "not_member" ? "Photos are shared with the people who were there." : "Trip photos stay up for a week after the trip."}
              </Text>
            </View>
          ) : empty && asked ? (
            <Animated.View entering={FadeIn.duration(200)} exiting={FadeOut.duration(120)} style={styles.empty} testID="album-empty">
              <Pair pose="together" size={56} />
              <Text style={ts.section}>No photos yet</Text>
              <Text style={[ts.rowSub, styles.centered]}>
                {"Add yours and everyone on this trip can see and save them. Where they were taken is removed."}
              </Text>
            </Animated.View>
          ) : note && !empty ? (
            <View style={styles.note}>
              <AppSymbol name={icons.clock} fallback={icons.clock.fallback} size={20} tintColor={colors.text} />
              <Text style={[ts.body, styles.noteText]}>{note}</Text>
            </View>
          ) : null}

          {why || waiting || (problem === "network" && !empty) ? (
            <Animated.View entering={FadeIn.duration(160)} exiting={FadeOut.duration(120)} layout={LinearTransition.duration(200)}>
              <Text style={[ts.rowSub, styles.problem]} accessibilityLiveRegion="polite" testID="album-problem">
                {why ?? (waiting ? "Waiting for a signal. Your photos send themselves." : "No signal. Showing what's on this phone.")}
              </Text>
            </Animated.View>
          ) : null}

          <View style={styles.grid}>
            {photos.map((p, i) => (
              <PhotoCell
                key={p.id}
                ref={(node) => {
                  cells.current[p.id] = node;
                }}
                uri={thumbs[p.id]}
                size={cell}
                index={i}
                owner={{ id: p.userId, name: p.by }}
                label={`Photo by ${p.userId === me ? "you" : p.by}, ${i + 1} of ${photos.length}`}
                onPress={() => void view(p.id)}
                testID={`photo-${i}`}
              />
            ))}
            {pending.map((p, i) => (
              <PhotoCell
                key={p.id}
                uri={thumbs[p.id]}
                size={cell}
                index={i}
                sending={p.state}
                label={p.state === "sending" ? "Your photo, sending" : "Your photo, waiting for a signal"}
                onPress={() => void stopSending(p.id)}
                testID={`pending-${i}`}
              />
            ))}
            {Array.from({ length: preparing }, (_, i) => (
              <PhotoCell key={`preparing-${i}`} uri={undefined} size={cell} index={i} sending="sending" label="Getting your photo ready" />
            ))}
          </View>
        </ScrollView>

        {canAdd || unsaved.length > 0 ? (
          <StickyFooter summary={canAdd && !empty ? "Only people on this trip can see these" : null}>
            <View style={styles.actions}>
              {open && unsaved.length > 0 ? (
                <View style={styles.action}>
                  <Button
                    label={saving ? `Saving ${Math.min(saving.done + 1, saving.total)} of ${saving.total}` : unsaved.length < theirs.length ? `Save ${unsaved.length} new` : "Save all"}
                    a11yLabel={`Save ${unsaved.length} photos to your phone`}
                    variant="ghost"
                    disabled={saving != null}
                    testID="album-save-all"
                    onPress={() => void saveAll()}
                  />
                </View>
              ) : null}
              {canAdd ? (
                <View style={styles.action}>
                  <Button label="Add photos" busy={picking} testID="album-add" onPress={() => void add()} />
                </View>
              ) : null}
            </View>
          </StickyFooter>
        ) : null}
      </Screen>

      {viewing ? (
        <PhotoViewer
          key={viewing.id}
          roomId={id}
          photos={photos}
          startId={viewing.id}
          from={viewing.from}
          rectOf={rectOf}
          me={me}
          host={album?.host ?? false}
          open={open}
          onClose={() => setViewing(null)}
        />
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  root: { flex: 1, backgroundColor: colors.bg },
  scroll: { paddingBottom: space.xl, flexGrow: 1 },
  count: { marginTop: space.xs },
  note: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm + 2,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    paddingHorizontal: space.md,
    paddingVertical: 12,
    marginTop: space.md,
  },
  noteText: { flex: 1 },
  problem: { marginTop: space.md },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: GAP, marginTop: space.md },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", gap: space.sm, paddingVertical: space.xl * 2, paddingHorizontal: space.lg },
  centered: { textAlign: "center" },
  actions: { flexDirection: "row", gap: space.sm },
  action: { flex: 1 },
}));
