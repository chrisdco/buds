/**
 * Pair, 2x2: the two buds, doing what the trip is doing. Same data as the
 * Trip widget. Widgets can't animate, so each pose is one picture
 * (scripts/render-widget-art.mjs). Same runtime rules as trip.tsx.
 */
import { Box, Column, Image, Text } from "@expo/ui/jetpack-compose";
import { background, cornerRadius, fillMaxSize, height, openURL, padding, size, width } from "@expo/ui/jetpack-compose/modifiers";
import { createWidget } from "expo-widgets";

import type { TripWidgetProps } from "@/features/widgets/build";

const Pair = createWidget<TripWidgetProps>(
  "Pair",
  (props, environment) => {
    "widget";
    const env = environment as unknown as { colorScheme?: string; width?: number; height?: number };
    const dark = env.colorScheme === "dark";
    const now = Date.now();
    const views = props.views;
    const v = views.find((x) => x.untilMs == null || x.untilMs > now) ?? views[views.length - 1];

    const PAD = 16;
    const w = Math.max(100, env.width ?? 160) - PAD * 2;
    const h = Math.max(80, env.height ?? 160) - PAD * 2;
    const HEAD = 44;
    // The art is 140 x 64; it takes what the words leave.
    const artW = Math.min(w, Math.floor((Math.max(24, h - HEAD - 8) * 140) / 64), 200);
    const artH = Math.floor((artW * 64) / 140);
    return (
      <Column
        modifiers={[
          fillMaxSize(),
          background(dark ? "#212123" : "#FFFFFF"),
          cornerRadius(24),
          padding(PAD, PAD, PAD, PAD),
          openURL(v.url),
        ]}
      >
        <Column modifiers={[width(w), height(HEAD)]}>
          <Text color={dark ? "#ABABAB" : "#5E5E5E"} maxLines={1} overflow="ellipsis" style={{ fontSize: 13 }}>
            {v.pairTop}
          </Text>
          <Text color={dark ? "#F0F0F0" : "#000000"} maxLines={1} overflow="ellipsis" style={{ fontSize: 18, fontWeight: "bold" }}>
            {v.pairMain}
          </Text>
        </Column>
        <Box contentAlignment="bottomCenter" modifiers={[width(w), height(h - HEAD)]}>
          <Image source={{ uri: `buds_widget_pair_${v.pose}` }} modifiers={[size(artW, artH)]} />
        </Box>
      </Column>
    );
  },
  {
    views: [
      {
        untilMs: null,
        kind: "idle",
        eyebrow: "No trips planned",
        headline: "Where to next?",
        side: null,
        foot: null,
        cta: "Start a trip",
        url: "buds://create",
        dots: [],
        pose: "asleep",
        pairTop: "No trips planned",
        pairMain: "Resting",
      },
    ],
  },
);

export default Pair;
