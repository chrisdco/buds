/**
 * Trip, 4x2: the road, with everyone's dot between the start and the flag.
 * Words and dots come from features/widgets/build.ts; this only draws them.
 *
 * Runs in the isolated widget runtime: no imports at runtime, no hooks, no
 * animation. Glance rules that shape it: at most 10 children a row, column or
 * box; explicit widths; only bold and regular. Greys are the theme's, copied
 * (theme.ts can't be imported here). It follows the phone's light or dark.
 */
import { Box, Column, Image, Row, Text } from "@expo/ui/jetpack-compose";
import { background, cornerRadius, fillMaxSize, height, openURL, padding, size, width } from "@expo/ui/jetpack-compose/modifiers";
import { createWidget } from "expo-widgets";

import type { TripWidgetProps } from "@/features/widgets/build";

const Trip = createWidget<TripWidgetProps>(
  "Trip",
  (props, environment) => {
    "widget";
    const env = environment as unknown as { colorScheme?: string; width?: number; height?: number };
    const dark = env.colorScheme === "dark";
    const card = dark ? "#212123" : "#FFFFFF";
    const fg = dark ? "#F0F0F0" : "#000000";
    const dim = dark ? "#ABABAB" : "#5E5E5E";
    const track = dark ? "#3C3C40" : "#DEDEDE";
    const trail = dark ? "#6BA1F8" : "#276EF1";
    const cta = dark ? "#FFFFFF" : "#000000";
    const onCta = dark ? "#000000" : "#FFFFFF";

    const now = Date.now();
    const views = props.views;
    const v = views.find((x) => x.untilMs == null || x.untilMs > now) ?? views[views.length - 1];

    const PAD = 16;
    const w = Math.max(160, env.width ?? 320) - PAD * 2;
    const h = Math.max(60, env.height ?? 160);
    // Launchers give "4x2" anything from 110 to 220 dp. Drop the least first.
    const showFoot = h >= 144;
    const showRoad = h >= 96;
    const HEAD = 46;
    const FOOT = 36;
    // Nobody on the road: the Pair sits on it, if there's height to spare.
    const spare = h - (PAD * 2 + HEAD + 28 + FOOT);
    const pairH = v.dots.length === 0 && spare >= 52 ? Math.min(52, spare - 12) : 0;
    const ROAD = 28 + (pairH > 0 ? pairH - 11 : 0);
    const used = PAD * 2 + HEAD + (showRoad ? ROAD : 0) + (showFoot ? FOOT : 0);
    const gaps = (showRoad ? 1 : 0) + (showFoot ? 1 : 0);
    const gap = gaps > 0 ? Math.max(0, Math.floor((h - used) / gaps)) : 0;

    // The road ends at the flag. Dots keep a sliver of themselves showing.
    const FLAG = 24;
    const DOT = 26;
    const roadW = w - FLAG - 6;
    const span = roadW - DOT;
    const step = Math.min(17, Math.floor(span / Math.max(1, v.dots.length)));
    const xs = v.dots.map((d) => Math.round(d.at * span));
    for (let i = xs.length - 2; i >= 0; i--) xs[i] = Math.min(xs[i], xs[i + 1] - step);
    for (let i = 0; i < xs.length; i++) xs[i] = Math.max(xs[i], i * step);
    // Drawn in order, so you go last: never under someone else's dot.
    const order = v.dots.map((_, i) => i).sort((a, b) => Number(v.dots[a].label === "You") - Number(v.dots[b].label === "You"));
    const lead = xs.length > 0 ? xs[xs.length - 1] + DOT / 2 : 0;

    const sideW = v.side ? Math.min(Math.floor(w / 2), v.side.length * 7 + 10) : 0;
    const pillW = v.cta.length * 7 + 36;
    return (
      <Column modifiers={[fillMaxSize(), background(card), cornerRadius(24), padding(PAD, PAD, PAD, PAD), openURL(v.url)]}>
        <Column modifiers={[width(w), height(HEAD)]}>
          <Row modifiers={[width(w)]}>
            <Text color={dim} maxLines={1} overflow="ellipsis" modifiers={[width(w - sideW)]} style={{ fontSize: 13 }}>
              {v.eyebrow}
            </Text>
            {v.side ? (
              <Text color={dim} maxLines={1} modifiers={[width(sideW)]} style={{ fontSize: 13, textAlign: "right" }}>
                {v.side}
              </Text>
            ) : null}
          </Row>
          <Text color={fg} maxLines={1} overflow="ellipsis" modifiers={[width(w)]} style={{ fontSize: 21, fontWeight: "bold" }}>
            {v.headline}
          </Text>
        </Column>
        {showRoad ? <Row modifiers={[height(gap)]} /> : null}
        {showRoad ? (
          <Box contentAlignment={pairH > 0 ? "bottomStart" : "centerStart"} modifiers={[width(w), height(ROAD)]}>
            {pairH > 0 ? (
              <Row modifiers={[padding(4, 0, 0, 16)]}>
                <Image source={{ uri: `buds_widget_pair_${v.pose}` }} modifiers={[size(Math.floor((pairH * 140) / 64), pairH)]} />
              </Row>
            ) : null}
            <Row modifiers={[padding(0, 0, 0, pairH > 0 ? 11 : 0)]}>
              <Box modifiers={[width(roadW), height(6), background(track), cornerRadius(3)]} />
            </Row>
            {lead > 0 ? <Box modifiers={[width(lead), height(6), background(trail), cornerRadius(3)]} /> : null}
            <Row modifiers={[padding(w - FLAG, 0, 0, pairH > 0 ? 2 : 0)]}>
              <Box contentAlignment="center" modifiers={[size(FLAG, FLAG), background(cta), cornerRadius(FLAG / 2)]}>
                <Image source={{ uri: "buds_widget_flag" }} tint={onCta} modifiers={[size(14, 14)]} />
              </Box>
            </Row>
            {order.map((i) => (
              <Row key={i} modifiers={[padding(xs[i], 0, 0, 0)]}>
                <Box contentAlignment="center" modifiers={[size(DOT, DOT), background(card), cornerRadius(DOT / 2)]}>
                  <Box contentAlignment="center" modifiers={[size(DOT - 4, DOT - 4), background(v.dots[i].color), cornerRadius(DOT / 2 - 2)]}>
                    <Text color="#000000" maxLines={1} style={{ fontSize: v.dots[i].label.length > 1 ? 9 : 12, fontWeight: "bold" }}>
                      {v.dots[i].label}
                    </Text>
                  </Box>
                </Box>
              </Row>
            ))}
          </Box>
        ) : null}
        {showFoot ? <Row modifiers={[height(gap)]} /> : null}
        {showFoot ? (
          <Row verticalAlignment="center" modifiers={[width(w), height(FOOT)]}>
            <Text color={dim} maxLines={1} overflow="ellipsis" modifiers={[width(w - pillW - 8)]} style={{ fontSize: 14 }}>
              {v.foot ?? ""}
            </Text>
            <Row modifiers={[width(8)]} />
            <Box contentAlignment="center" modifiers={[size(pillW, FOOT), background(cta), cornerRadius(FOOT / 2)]}>
              <Text color={onCta} maxLines={1} style={{ fontSize: 14, fontWeight: "bold" }}>
                {v.cta}
              </Text>
            </Box>
          </Row>
        ) : null}
      </Column>
    );
  },
  {
    views: [
      {
        kind: "idle",
        eyebrow: "No trips planned",
        headline: "Where to next?",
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

export default Trip;
