import type { ComponentRef, Ref } from "react";
import { Image, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";

import { fontFamily } from "@/constants/fonts";
import { pair, paper } from "@/constants/theme";
import { routeShape } from "./recapShape";

// The picture people send: always paper, whatever the theme. Square corners
// here, because a JPEG has no see-through; the screen rounds what it shows.
const GAP = 6;
const PAD = 16;

export function RecapCard({
  width,
  title,
  line,
  when,
  photos,
  track,
  ref,
}: {
  width: number;
  title: string;
  line: string;
  when: string | null;
  /** Up to three, in order. */
  photos: string[];
  track: readonly (readonly [number, number])[] | null;
  ref?: Ref<ComponentRef<typeof View>>;
}) {
  const inner = width - PAD * 2;
  const tall = Math.round(inner * 0.86);
  // No photos: the way you went is the picture.
  const roadH = photos.length > 0 ? 56 : Math.round(inner * 0.62);
  const road = track ? routeShape(track, inner, roadH, 10) : null;
  const side = Math.round((inner - GAP) * 0.38);
  return (
    <View ref={ref} collapsable={false} style={[styles.card, { width }]} accessible accessibilityLabel={[title, line, when].filter(Boolean).join(", ")}>
      {photos.length > 0 ? (
        <View style={[styles.photos, { height: photos.length === 1 ? Math.round(inner * 0.78) : tall }]}>
          <Image source={{ uri: photos[0] }} style={[styles.photo, styles.grow]} resizeMode="cover" fadeDuration={0} />
          {photos.length === 2 ? <Image source={{ uri: photos[1] }} style={[styles.photo, styles.grow]} resizeMode="cover" fadeDuration={0} /> : null}
          {photos.length > 2 ? (
            <View style={[styles.stack, { width: side }]}>
              {photos.slice(1, 3).map((uri) => (
                <Image key={uri} source={{ uri }} style={[styles.photo, styles.grow]} resizeMode="cover" fadeDuration={0} />
              ))}
            </View>
          ) : null}
        </View>
      ) : null}
      {photos.length === 0 && road ? <Road road={road} width={inner} height={roadH} /> : null}
      <Text style={[styles.title, photos.length === 0 && !road && styles.titleAlone]} numberOfLines={2} allowFontScaling={false}>
        {title}
      </Text>
      {line ? (
        <Text style={styles.line} numberOfLines={1} allowFontScaling={false}>
          {line}
        </Text>
      ) : null}
      {photos.length > 0 && road ? <Road road={road} width={inner} height={roadH} /> : <View style={styles.space} />}
      <View style={styles.foot}>
        <Text style={styles.when} allowFontScaling={false}>
          {when ?? ""}
        </Text>
        <Text style={styles.mark} allowFontScaling={false}>
          buds
        </Text>
      </View>
    </View>
  );
}

function Road({ road, width, height }: { road: NonNullable<ReturnType<typeof routeShape>>; width: number; height: number }) {
  return (
    <Svg width={width} height={height}>
      <Path d={road.d} stroke={pair.blue} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <Circle cx={road.start.x} cy={road.start.y} r={5} fill={paper.ink} />
      <Circle cx={road.end.x} cy={road.end.y} r={6} fill={pair.teal} />
    </Svg>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: paper.bg, padding: PAD },
  photos: { flexDirection: "row", gap: GAP },
  stack: { gap: GAP },
  photo: { borderRadius: 10, backgroundColor: paper.dim },
  grow: { flex: 1 },
  title: { color: paper.ink, fontSize: 26, lineHeight: 31, fontFamily: fontFamily.serif, letterSpacing: -0.3, marginTop: 14 },
  titleAlone: { marginTop: 64 },
  line: { color: paper.dim, fontSize: 14, lineHeight: 20, fontFamily: fontFamily.medium, marginTop: 2 },
  space: { height: 16 },
  foot: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" },
  when: { color: paper.dim, fontSize: 12, fontFamily: fontFamily.medium },
  mark: { color: paper.ink, fontSize: 20, lineHeight: 24, fontFamily: fontFamily.serif },
});
