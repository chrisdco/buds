import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";

import { PressScale } from "@/components/PressScale";
import { fitWidth } from "@/components/illustrations/scene";
import { AppSymbol, icons } from "@/components/Symbol";
import { radius, space } from "@/constants/theme";

import { TRIP_IDEAS, type TripIdea } from "@/features/home/tripIdeas";
import { makeStyles, useCardTints, useColors, useTypeScale } from "@/theme";

// Below-the-fold Home sections (Uber's carousels). Both
// bleed to the screen edge: the Screen gutter is cancelled on the scroller
// and re-added as content padding, so the first card lines up with the
// rest of the page and the next one peeks in from the right.

const GUTTER = 20; // Screen's horizontal padding
const ART_H = 160;

/** Wide art cards, one and a bit per screen, so the scroll is discoverable. */
export function IdeaCarousel({ onSelect }: { onSelect: (idea: TripIdea) => void }) {
  const styles = useStyles();
  const ts = useTypeScale();
  const tints = useCardTints();
  const { width } = useWindowDimensions();
  const cardW = Math.round((width - GUTTER * 2) * 0.82);
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.bleed}
      contentContainerStyle={styles.row}
      snapToInterval={cardW + space.md}
      decelerationRate="fast"
    >
      {TRIP_IDEAS.map((idea) => (
        <PressScale
          key={idea.id}
          style={{ width: cardW }}
          accessibilityRole="button"
          accessibilityLabel={idea.title}
          accessibilityHint={`${idea.sub}. Opens a new trip, prefilled.`}
          testID={`home-idea-${idea.id}`}
          onPress={() => onSelect(idea)}
        >
          <View style={[styles.art, { backgroundColor: tints[idea.tint] }]}>
            <idea.Art width={fitWidth(idea.Art, cardW * 0.7, ART_H - space.md * 2)} />
          </View>
          <Text style={[ts.rowTitle, styles.cardTitle]} numberOfLines={1}>
            {idea.title}
          </Text>
          <Text style={ts.rowSub} numberOfLines={1}>
            {idea.sub}
          </Text>
        </PressScale>
      ))}
    </ScrollView>
  );
}

/** The two ways in that need no place: share where you are, or join. */
export function QuickTiles({ onShare, onJoin }: { onShare: () => void; onJoin: () => void }) {
  const styles = useStyles();
  const colors = useColors();
  const ts = useTypeScale();
  const tiles = [
    { id: "share-live", title: "Share live", sub: "Show where you are", icon: icons.navigate, onPress: onShare },
    { id: "join", title: "Join a trip", sub: "Code or QR", icon: icons.code, onPress: onJoin },
  ];
  return (
    <View style={styles.tiles}>
      {tiles.map((t) => (
        <PressScale
          key={t.id}
          style={styles.tile}
          accessibilityRole="button"
          accessibilityLabel={`${t.title}. ${t.sub}`}
          testID={`home-${t.id}`}
          onPress={t.onPress}
        >
          <AppSymbol name={t.icon} fallback={t.icon.fallback} size={26} tintColor={colors.text} />
          <View>
            <Text style={ts.rowTitle} numberOfLines={1}>
              {t.title}
            </Text>
            <Text style={ts.rowSub} numberOfLines={1}>
              {t.sub}
            </Text>
          </View>
        </PressScale>
      ))}
    </View>
  );
}

/** One quiet line where Home ends; the details live on the privacy page. */
export function PrivacyLine({ onPress }: { onPress: () => void }) {
  const styles = useStyles();
  const colors = useColors();
  const ts = useTypeScale();
  return (
    <Pressable
      style={({ pressed }) => [styles.privacy, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityHint="Opens what Buds stores and who sees it"
      testID="home-privacy"
      onPress={onPress}
    >
      <AppSymbol name={icons.shield} fallback={icons.shield.fallback} size={20} tintColor={colors.textDim} />
      <Text style={[ts.rowSub, styles.privacyText]}>Only your group sees you, and only during the trip.</Text>
      <AppSymbol name={icons.chevron} fallback={icons.chevron.fallback} size={18} tintColor={colors.textDim} />
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => ({
  bleed: { marginHorizontal: -GUTTER },
  row: { paddingHorizontal: GUTTER, gap: space.md },
  // The whole figure, fitted and centered on its tint: no crop, so heads
  // and feet never fall off the panel.
  art: {
    height: ART_H,
    borderRadius: radius.lg,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  tiles: { flexDirection: "row", gap: space.sm + 4, marginTop: space.lg },
  tile: {
    flex: 1,
    minHeight: 112,
    justifyContent: "space-between",
    padding: space.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
  },
  cardTitle: { marginTop: space.sm + 2 },
  privacy: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    marginTop: space.xl,
    paddingVertical: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  privacyText: { flex: 1 },
  pressed: { opacity: 0.6 },
}));
