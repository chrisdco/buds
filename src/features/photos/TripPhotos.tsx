import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { Image, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import Animated, { FadeIn, LinearTransition } from "react-native-reanimated";

import { GroupedCard, ListRow, SectionHeader } from "@/components/layout";
import { PressScale } from "@/components/PressScale";
import { icons } from "@/components/Symbol";
import { fontFamily } from "@/constants/fonts";
import { radius, space } from "@/constants/theme";
import { getAppConfig } from "@/lib/appConfig";
import { usePhotosStore } from "@/stores/photosStore";
import { makeStyles } from "@/theme";
import { dayLabel, isOpen } from "./album";

const SHOWN = 3;
const GAP = 4;
const SCREEN_PAD = 20;
const WEEK_MS = 7 * 86_400_000;

/**
 * Photos on a trip's page: the first few, or the offer to add some while
 * the album is open. Nothing at all for an old trip that never had any.
 */
export function TripPhotos({ roomId, endedAtMs }: { roomId: string; endedAtMs?: number }) {
  const styles = useStyles();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const album = usePhotosStore((s) => s.albums[roomId]);
  const thumbs = usePhotosStore((s) => s.thumbs);
  const pendingAll = usePhotosStore((s) => s.pending);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const on = getAppConfig().photos.on;
  const recent = endedAtMs == null || nowMs - endedAtMs < WEEK_MS;

  useFocusEffect(
    useCallback(() => {
      setNowMs(Date.now());
      const photos = usePhotosStore.getState();
      // Long over: what's on the phone is all there is.
      void (on && recent ? photos.load(roomId) : photos.hydrate());
    }, [on, recent, roomId]),
  );

  const ids = [...(album?.photos ?? []), ...pendingAll.filter((p) => p.roomId === roomId)].map((p) => p.id);
  const openAlbum = () => router.push({ pathname: "/album/[id]", params: { id: roomId } });
  const have = ids.filter((id) => thumbs[id]);

  if (ids.length === 0) {
    if (!on || !isOpen(album, nowMs)) return null;
    return (
      <Animated.View entering={FadeIn.duration(200)} layout={LinearTransition.duration(200)} style={styles.offer}>
        <GroupedCard>
          <ListRow
            icon={icons.photos}
            title="Add photos"
            sub={album?.untilMs != null ? `Shared with this trip until ${dayLabel(album.untilMs)}` : "Shared with everyone on this trip"}
            chevron
            testID="trip-add-photos"
            onPress={openAlbum}
          />
        </GroupedCard>
      </Animated.View>
    );
  }
  const size = Math.floor((width - SCREEN_PAD * 2 - GAP * (SHOWN - 1)) / SHOWN);
  const shown = have.slice(0, SHOWN);
  const more = ids.length - shown.length;
  return (
    <View testID="trip-photos">
      <SectionHeader title={`Photos · ${ids.length}`} onMore={openAlbum} moreLabel="See all photos" />
      <PressScale onPress={openAlbum} accessibilityRole="button" accessibilityLabel={`${ids.length} photos, open the album`} style={styles.strip}>
        {shown.map((id, i) => (
          <Animated.View key={id} entering={FadeIn.duration(200)} style={[styles.cell, { width: size, height: size }]}>
            <Image source={{ uri: thumbs[id] }} style={StyleSheet.absoluteFill} resizeMode="cover" />
            {i === SHOWN - 1 && more > 0 ? (
              <View style={[StyleSheet.absoluteFill, styles.more]}>
                <Text style={styles.moreText}>{`+${more}`}</Text>
              </View>
            ) : null}
          </Animated.View>
        ))}
      </PressScale>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  offer: { marginTop: space.md },
  strip: { flexDirection: "row", gap: GAP },
  cell: { borderRadius: radius.md, overflow: "hidden", backgroundColor: colors.surface },
  more: { alignItems: "center", justifyContent: "center", backgroundColor: colors.scrim, opacity: 0.82 },
  moreText: { color: colors.text, fontSize: 20, fontFamily: fontFamily.semiBold },
}));
