import { useState, type ComponentRef, type Ref } from "react";
import { Image, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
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
  onDrawn,
  ref,
}: {
  width: number;
  title: string;
  line: string;
  when: string | null;
  /** Up to three, in order. */
  photos: { id: string; uri: string }[];
  track: readonly (readonly [number, number])[] | null;
  /** A photo is on the card: before that, a picture of it has a grey hole. */
  onDrawn?: (uri: string) => void;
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
          <Photo key={photos[0].id} uri={photos[0].uri} style={styles.grow} onDrawn={onDrawn} />
          {photos.length === 2 ? <Photo key={photos[1].id} uri={photos[1].uri} style={styles.grow} onDrawn={onDrawn} /> : null}
          {photos.length > 2 ? (
            <View style={[styles.stack, { width: side }]}>
              {photos.slice(1, 3).map((p) => (
                <Photo key={p.id} uri={p.uri} style={styles.grow} onDrawn={onDrawn} />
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

/** The small copy stays underneath until the big one is there to cover it. */
function Photo({ uri, style, onDrawn }: { uri: string; style: StyleProp<ViewStyle>; onDrawn?: (uri: string) => void }) {
  const [last, setLast] = useState<string | null>(null);
  const done = () => {
    setLast(uri);
    onDrawn?.(uri);
  };
  return (
    <View style={[styles.photo, style]}>
      {last && last !== uri ? <Image source={{ uri: last }} style={StyleSheet.absoluteFill} resizeMode="cover" fadeDuration={0} /> : null}
      {/* One that can't be read won't get better by waiting. */}
      <Image key={uri} source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" fadeDuration={0} onLoad={done} onError={() => onDrawn?.(uri)} testID="card-photo" />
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
  photo: { borderRadius: 10, overflow: "hidden", backgroundColor: paper.dim },
  grow: { flex: 1 },
  title: { color: paper.ink, fontSize: 26, lineHeight: 31, fontFamily: fontFamily.serif, letterSpacing: -0.3, marginTop: 14 },
  titleAlone: { marginTop: 64 },
  line: { color: paper.dim, fontSize: 14, lineHeight: 20, fontFamily: fontFamily.medium, marginTop: 2 },
  space: { height: 16 },
  foot: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" },
  when: { color: paper.dim, fontSize: 12, fontFamily: fontFamily.medium },
  mark: { color: paper.ink, fontSize: 20, lineHeight: 24, fontFamily: fontFamily.serif },
});
