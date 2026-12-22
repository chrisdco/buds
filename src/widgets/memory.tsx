/**
 * Trip photos, 2x2: one photo from a past trip, like a print with its name
 * under it. The photo is the small copy already on this phone. Same runtime
 * rules as trip.tsx.
 */
import { Box, Column, Image, Text } from "@expo/ui/jetpack-compose";
import { background, cornerRadius, fillMaxSize, height, openURL, padding, size, width } from "@expo/ui/jetpack-compose/modifiers";
import { createWidget } from "expo-widgets";

import type { MemoryWidgetProps } from "@/features/widgets/memory";

const Memory = createWidget<MemoryWidgetProps>(
  "Memory",
  (props, environment) => {
    "widget";
    const env = environment as unknown as { colorScheme?: string; width?: number; height?: number };
    const dark = env.colorScheme === "dark";
    const now = Date.now();
    const views = props.views;
    const v = views.find((x) => x.untilMs == null || x.untilMs > now) ?? views[views.length - 1];

    const PAD = 8;
    const w = Math.max(100, env.width ?? 160) - PAD * 2;
    const h = Math.max(80, env.height ?? 160) - PAD * 2;
    const WORDS = 44;
    const photoH = Math.max(24, h - WORDS);
    const artW = Math.min(w - 24, Math.floor(((photoH - 12) * 140) / 64), 200);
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
        {v.uri ? (
          <Image source={{ uri: v.uri }} contentScale="crop" modifiers={[size(w, photoH), cornerRadius(16)]} />
        ) : (
          <Box contentAlignment="center" modifiers={[size(w, photoH), background(dark ? "#2F2F32" : "#F3F3F3"), cornerRadius(16)]}>
            <Image source={{ uri: "buds_widget_pair_together" }} modifiers={[size(artW, Math.floor((artW * 64) / 140))]} />
          </Box>
        )}
        <Column modifiers={[width(w), height(WORDS), padding(6, 5, 6, 0)]}>
          <Text color={dark ? "#F0F0F0" : "#000000"} maxLines={1} overflow="ellipsis" style={{ fontSize: 15, fontWeight: "bold" }}>
            {v.title}
          </Text>
          <Text color={dark ? "#ABABAB" : "#5E5E5E"} maxLines={1} overflow="ellipsis" style={{ fontSize: 12 }}>
            {v.when}
          </Text>
        </Column>
      </Column>
    );
  },
  { views: [{ untilMs: null, uri: null, title: "Trip photos", when: "They'll show up here", url: "buds://" }] },
);

export default Memory;
