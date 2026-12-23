/**
 * Start, 4x1: four ways to get going, one tap each. Nothing to refresh.
 * Same runtime rules as trip.tsx.
 */
import { Box, Column, Image, Row, Text } from "@expo/ui/jetpack-compose";
import { background, cornerRadius, fillMaxSize, height, openURL, size, width } from "@expo/ui/jetpack-compose/modifiers";
import { createWidget } from "expo-widgets";

const Start = createWidget("Start", (_props, environment) => {
  "widget";
  const env = environment as unknown as { colorScheme?: string; width?: number; height?: number };
  const dark = env.colorScheme === "dark";
  const fg = dark ? "#F0F0F0" : "#000000";
  const w = Math.max(200, env.width ?? 320);
  const h = Math.max(48, env.height ?? 84);
  // One row of icons when the launcher's row is short; the icon still says
  // its name to a screen reader.
  const labels = h >= 76;
  const tile = Math.min(48, Math.max(36, h - (labels ? 36 : 16)));
  const cell = Math.floor((w - 16) / 4);
  const items = [
    { icon: "buds_widget_flag", label: "Meet up", url: "buds://create/meet" },
    { icon: "buds_widget_convoy", label: "Convoy", url: "buds://create/convoy" },
    { icon: "buds_widget_live", label: "Share live", url: "buds://create/live" },
    { icon: "buds_widget_scan", label: "Scan", url: "buds://join?scan=1" },
  ];
  return (
    <Box contentAlignment="center" modifiers={[fillMaxSize(), background(dark ? "#212123" : "#FFFFFF"), cornerRadius(24)]}>
      <Row verticalAlignment="center" modifiers={[width(cell * 4), height(h)]}>
        {items.map((it) => (
          <Column
            key={it.icon}
            horizontalAlignment="center"
            verticalArrangement="center"
            modifiers={[width(cell), height(h), openURL(it.url)]}
          >
            <Box contentAlignment="center" modifiers={[size(tile, tile), background(dark ? "#3C3C40" : "#EAEAEA"), cornerRadius(tile / 2)]}>
              <Image source={{ uri: it.icon }} tint={fg} contentDescription={labels ? undefined : it.label} modifiers={[size(22, 22)]} />
            </Box>
            {labels ? <Row modifiers={[height(4)]} /> : null}
            {labels ? (
              <Text color={fg} maxLines={1} style={{ fontSize: 12 }}>
                {it.label}
              </Text>
            ) : null}
          </Column>
        ))}
      </Row>
    </Box>
  );
}, {});

export default Start;
