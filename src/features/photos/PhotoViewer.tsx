import * as Haptics from "expo-haptics";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { BackHandler, FlatList, Image, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  Easing,
  ReduceMotion,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";

import { PressScale } from "@/components/PressScale";
import { AppSymbol, icons } from "@/components/Symbol";
import { fontFamily } from "@/constants/fonts";
import { palettes, radius, space } from "@/constants/theme";
import { usePhotosStore } from "@/stores/photosStore";
import { showNotice, useUiStore } from "@/stores/uiStore";
import type { AlbumPhoto } from "./album";
import { fetchFull, saveToGallery } from "./io";

// A photo opens out of its square and goes back into it. Swipe for the next
// one, pull down to close, pinch to look closer (it springs back). Always
// dark, whatever the theme: photos read best on black.
const ink = palettes.dark;
const EASE = Easing.bezier(0.23, 1, 0.32, 1);
const OPEN = { duration: 260, easing: EASE, reduceMotion: ReduceMotion.System } as const;
const CLOSE = { duration: 200, easing: EASE, reduceMotion: ReduceMotion.System } as const;
const BACK = { duration: 260, dampingRatio: 0.9, reduceMotion: ReduceMotion.System } as const;
const PULL_PX = 110;
const PULL_FLICK = 900;

export interface Rect {
  x: number;
  y: number;
  size: number;
}

export function PhotoViewer({
  roomId,
  photos,
  startId,
  from,
  rectOf,
  me,
  host,
  open,
  onClose,
}: {
  roomId: string;
  photos: AlbumPhoto[];
  startId: string;
  /** The square it opens from; null just fades. */
  from: Rect | null;
  /** Where a photo's square is now, for the way back. */
  rectOf: (id: string) => Promise<Rect | null>;
  me: string | null;
  host: boolean;
  /** The shared album is still there: full sizes, removing, reporting. */
  open: boolean;
  onClose: () => void;
}) {
  const { width: W, height: H } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const thumbs = usePhotosStore((s) => s.thumbs);
  const [index, setIndex] = useState(() => Math.max(0, photos.findIndex((p) => p.id === startId)));
  const [saving, setSaving] = useState<Record<string, "busy" | "done">>({});
  const list = useRef<FlatList<AlbumPhoto>>(null);
  const closing = useRef(false);
  const at = Math.min(index, photos.length - 1);
  const photo = photos[at] as AlbumPhoto | undefined;

  const p = useSharedValue(0);
  const pull = useSharedValue(0);
  // The square, as an offset from the middle of the screen and a scale.
  const ox = useSharedValue(from ? from.x + from.size / 2 - W / 2 : 0);
  const oy = useSharedValue(from ? from.y + from.size / 2 - H / 2 : 0);
  const os = useSharedValue(from ? from.size / W : 0.94);

  useEffect(() => {
    p.set(withTiming(1, OPEN));
  }, [p]);

  const close = async () => {
    if (closing.current) return;
    closing.current = true;
    const r = photo ? await rectOf(photo.id) : null;
    const seen = r != null && r.y > -r.size && r.y < H;
    ox.set(seen ? r.x + r.size / 2 - W / 2 : 0);
    oy.set(seen ? r.y + r.size / 2 - H / 2 : 0);
    os.set(seen ? r.size / W : 0.94);
    pull.set(withTiming(0, CLOSE));
    p.set(
      withTiming(0, CLOSE, () => {
        scheduleOnRN(onClose);
      }),
    );
  };
  // Back, a pull down, the cross, or the last photo being taken away.
  const [leaving, setLeaving] = useState(false);
  const leave = leaving || photos.length === 0;
  const onLeave = useEffectEvent(() => void close());
  useEffect(() => {
    if (leave) onLeave();
  }, [leave]);
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      setLeaving(true);
      return true;
    });
    return () => sub.remove();
  }, []);

  const pan = useMemo(() => {
    return Gesture.Pan()
      .maxPointers(1)
      .activeOffsetY([-14, 14])
      .failOffsetX([-14, 14])
      .onUpdate((e) => {
        pull.set(e.translationY > 0 ? e.translationY : e.translationY * 0.2);
      })
      .onEnd((e) => {
        if (e.translationY > PULL_PX || (e.translationY > 0 && e.velocityY > PULL_FLICK)) scheduleOnRN(setLeaving, true);
        else pull.set(withSpring(0, { ...BACK, velocity: e.velocityY }));
      });
  }, [pull]);

  const backdrop = useAnimatedStyle(() => ({ opacity: p.get() * interpolate(Math.abs(pull.get()), [0, 400], [1, 0.35], "clamp") }));
  const chrome = useAnimatedStyle(() => ({ opacity: p.get() * interpolate(Math.abs(pull.get()), [0, 60], [1, 0], "clamp") }));
  const stage = useAnimatedStyle(() => {
    const k = p.get();
    return {
      opacity: interpolate(k, [0, 0.3], [0, 1], "clamp"),
      transform: [
        { translateX: ox.get() * (1 - k) },
        { translateY: oy.get() * (1 - k) + pull.get() },
        { scale: interpolate(k, [0, 1], [os.get(), 1]) * interpolate(Math.max(0, pull.get()), [0, 500], [1, 0.8], "clamp") },
      ],
    };
  });

  const save = async () => {
    if (!photo || saving[photo.id]) return;
    const { id } = photo;
    setSaving((s) => ({ ...s, [id]: "busy" }));
    const uri = (open ? await fetchFull(roomId, id) : null) ?? (open ? null : (thumbs[id] ?? null));
    const ok = uri != null && (await saveToGallery(uri));
    setSaving((s) => {
      const next = { ...s };
      if (ok) next[id] = "done";
      else delete next[id];
      return next;
    });
    if (ok) {
      usePhotosStore.getState().markSaved(roomId, id);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } else {
      void showNotice("Couldn't save it", uri ? "Check that Buds may save photos, then try again." : "There's no signal right now. Try again in a bit.");
    }
  };

  const mine = photo != null && photo.userId === me;
  const canRemove = open && (mine || host);
  const takeDown = async () => {
    if (!photo) return;
    const ok = await useUiStore.getState().requestConfirm(
      canRemove
        ? {
            title: mine ? "Take this photo back?" : "Remove this photo?",
            body: "It goes for everyone on the trip. Copies people already saved stay with them.",
            confirmLabel: mine ? "Take back" : "Remove",
            destructive: true,
          }
        : {
            title: "Report this photo?",
            body: "You won't see it again. If someone else reports it too, it's removed for everyone.",
            confirmLabel: "Report",
            destructive: true,
          },
    );
    if (!ok) return;
    if (!(await usePhotosStore.getState().remove(roomId, photo.id, canRemove ? "remove" : "report"))) {
      void showNotice("That didn't go through", "There's no signal right now. Try again in a bit.");
    }
  };

  const state = photo ? saving[photo.id] : undefined;
  return (
    <View style={StyleSheet.absoluteFill} testID="photo-viewer" accessibilityViewIsModal>
      <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, backdrop]} />
      <GestureDetector gesture={pan}>
        <Animated.View style={[StyleSheet.absoluteFill, stage]}>
          <FlatList
            ref={list}
            data={photos}
            keyExtractor={(x) => x.id}
            horizontal
            pagingEnabled
            initialScrollIndex={at}
            getItemLayout={(_, i) => ({ length: W, offset: W * i, index: i })}
            showsHorizontalScrollIndicator={false}
            windowSize={3}
            initialNumToRender={1}
            onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / W))}
            renderItem={({ item, index: i }) => (
              <Page roomId={roomId} photo={item} thumb={thumbs[item.id]} width={W} height={H} near={open && Math.abs(i - at) <= 1} />
            )}
          />
        </Animated.View>
      </GestureDetector>

      <Animated.View style={[styles.top, { paddingTop: insets.top + space.sm }, chrome]}>
        <PressScale onPress={() => setLeaving(true)} hitSlop={10} style={styles.round} accessibilityRole="button" accessibilityLabel="Close photo" testID="viewer-close">
          <AppSymbol name={icons.close} fallback={icons.close.fallback} size={22} tintColor={ink.text} />
        </PressScale>
        <View style={styles.who} accessibilityLiveRegion="polite">
          <Text style={styles.name} numberOfLines={1}>
            {mine ? "You" : photo?.by}
          </Text>
          <Text style={styles.count}>{photos.length > 0 ? `${at + 1} of ${photos.length}` : ""}</Text>
        </View>
        <View style={styles.spacer} />
      </Animated.View>

      <Animated.View style={[styles.bottom, { paddingBottom: insets.bottom + space.md }, chrome]}>
        <Action
          icon={state === "done" ? icons.check : icons.download}
          label={state === "busy" ? "Saving" : state === "done" ? "Saved" : "Save"}
          onPress={() => void save()}
          testID="viewer-save"
        />
        {canRemove ? (
          <Action icon={icons.trash} label={mine ? "Take back" : "Remove"} onPress={() => void takeDown()} testID="viewer-remove" />
        ) : open ? (
          <Action icon={icons.flag} label="Report" onPress={() => void takeDown()} testID="viewer-report" />
        ) : null}
      </Animated.View>
    </View>
  );
}

function Action({ icon, label, onPress, testID }: { icon: (typeof icons)[keyof typeof icons]; label: string; onPress: () => void; testID: string }) {
  return (
    <PressScale onPress={onPress} style={styles.action} accessibilityRole="button" accessibilityLabel={label} testID={testID}>
      <AppSymbol name={icon} fallback={icon.fallback} size={20} tintColor={ink.text} />
      <Text style={styles.actionText}>{label}</Text>
    </PressScale>
  );
}

/** The small copy at once, the full size over it when it's here. */
function Page({ roomId, photo, thumb, width, height, near }: { roomId: string; photo: AlbumPhoto; thumb?: string; width: number; height: number; near: boolean }) {
  const [full, setFull] = useState<string | null>(null);
  useEffect(() => {
    if (!near || full) return;
    let live = true;
    void fetchFull(roomId, photo.id).then((uri) => {
      if (live && uri) setFull(uri);
    });
    return () => {
      live = false;
    };
  }, [near, full, roomId, photo.id]);

  const zoom = useSharedValue(1);
  const pinch = useMemo(
    () =>
      Gesture.Pinch()
        .onUpdate((e) => {
          zoom.set(Math.max(1, Math.min(4, e.scale)));
        })
        .onFinalize(() => {
          zoom.set(withSpring(1, BACK));
        }),
    [zoom],
  );
  const zoomed = useAnimatedStyle(() => ({ transform: [{ scale: zoom.get() }] }));
  return (
    <GestureDetector gesture={pinch}>
      <Animated.View style={[{ width, height }, zoomed]} accessible accessibilityRole="image" accessibilityLabel={`Photo by ${photo.by}`}>
        {thumb ? <Image source={{ uri: thumb }} style={StyleSheet.absoluteFill} resizeMode="contain" fadeDuration={0} /> : null}
        {full ? <Image source={{ uri: full }} style={StyleSheet.absoluteFill} resizeMode="contain" fadeDuration={160} /> : null}
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  backdrop: { backgroundColor: ink.bg },
  top: { position: "absolute", top: 0, left: 0, right: 0, flexDirection: "row", alignItems: "center", paddingHorizontal: space.md },
  round: { width: 44, height: 44, borderRadius: 22, backgroundColor: ink.surfaceAlt, alignItems: "center", justifyContent: "center" },
  who: { flex: 1, alignItems: "center" },
  name: { color: ink.text, fontSize: 16, fontFamily: fontFamily.semiBold },
  count: { color: ink.textDim, fontSize: 13, fontFamily: fontFamily.medium, fontVariant: ["tabular-nums"] },
  spacer: { width: 44 },
  bottom: { position: "absolute", bottom: 0, left: 0, right: 0, flexDirection: "row", justifyContent: "center", gap: space.sm },
  action: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    minHeight: 48,
    paddingHorizontal: space.md + 4,
    borderRadius: radius.full,
    backgroundColor: ink.surfaceAlt,
  },
  actionText: { color: ink.text, fontSize: 15, fontFamily: fontFamily.semiBold },
});
