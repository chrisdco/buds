/**
 * The ongoing trip notification (Android). It fills the notification the
 * location service already shows (patches/expo-widgets, the id
 * "service"), so there's one entry in the shade, not two.
 *
 * System greys like Android's own timer and media notifications, no card
 * and no brand colour. Actions are pills: "I'm here" filled (the one to
 * press on arrival), sharing tonal. Runs in the isolated widget runtime: no imports at
 * runtime, no hooks, only props (made in features/notice/build.ts).
 * A button's return value is merged into the props natively, so it answers
 * at once; the app then does the work and posts the real state.
 */
import { Column, Row, Text, TextButton } from "@expo/ui/jetpack-compose";
import { cornerRadius, fillMaxWidth, padding, width } from "@expo/ui/jetpack-compose/modifiers";
import { createCustomNotification } from "expo-widgets";

import type { TripNoticeProps } from "@/features/notice/build";

const TripNotification = createCustomNotification<TripNoticeProps>("Trip", (props, environment) => {
  "widget";
  const dark = environment.colorScheme === "dark";
  const fg = dark ? "#E3E3E3" : "#1F1F1F";
  const muted = dark ? "#C4C7C5" : "#444746";
  const tonal = dark ? "#3A3B3E" : "#E1E2E6";
  const pressed = props.pressed ?? null;
  const headline =
    pressed === "here"
      ? "Checking you in…"
      : pressed === "share"
        ? props.sharing
          ? "Pausing…"
          : "Resuming…"
        : props.headline;
  const label = (
    <Text color={muted} maxLines={1} overflow="ellipsis" style={{ fontSize: 13 }}>
      {props.label}
    </Text>
  );
  return {
    collapsed: (
      <Column modifiers={[fillMaxWidth()]}>
        {label}
        <Text color={fg} maxLines={1} overflow="ellipsis" style={{ fontSize: 15 }}>
          {pressed || !props.sharing ? headline : (props.people ?? headline)}
        </Text>
      </Column>
    ),
    expanded: (
      <Column modifiers={[fillMaxWidth()]}>
        {label}
        <Text color={fg} maxLines={1} overflow="ellipsis" modifiers={[padding(0, 2, 0, 2)]} style={{ fontSize: 22 }}>
          {headline}
        </Text>
        {props.people ? (
          <Text color={muted} maxLines={1} overflow="ellipsis" style={{ fontSize: 14 }}>
            {props.people}
          </Text>
        ) : null}
        {props.note ? (
          <Text color={muted} maxLines={1} overflow="ellipsis" style={{ fontSize: 14 }}>
            {props.note}
          </Text>
        ) : null}
        {pressed ? null : (
          <Row horizontalArrangement="end" modifiers={[fillMaxWidth(), padding(0, 10, 0, 0)]}>
            {props.canCheckIn ? (
              <TextButton
                {...({ target: "trip-here" } as object)}
                colors={{ containerColor: fg, contentColor: dark ? "#1F1F1F" : "#FFFFFF" }}
                modifiers={[cornerRadius(18), padding(16, 8, 16, 8)]}
                onClick={() => ({ pressed: "here" })}
              >
                <Row>
                  <Text color={dark ? "#1F1F1F" : "#FFFFFF"} style={{ fontSize: 14 }}>
                    {"I'm here"}
                  </Text>
                </Row>
              </TextButton>
            ) : null}
            {props.canCheckIn ? <Row modifiers={[width(8)]} /> : null}
            <TextButton
              {...({ target: "trip-share" } as object)}
              colors={{ containerColor: tonal, contentColor: fg }}
              modifiers={[cornerRadius(18), padding(16, 8, 16, 8)]}
              onClick={() => ({ pressed: "share" })}
            >
              <Row>
                <Text color={fg} style={{ fontSize: 14 }}>
                  {props.sharing ? "Pause sharing" : "Resume sharing"}
                </Text>
              </Row>
            </TextButton>
          </Row>
        )}
      </Column>
    ),
  };
});

export default TripNotification;
