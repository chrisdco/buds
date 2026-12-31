import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, Text } from "react-native";

import { NavHeader } from "@/components/layout";
import { Screen } from "@/components/ui";
import { flowFor } from "@/features/create/flows";
import { Choice, FlowBody, NameFields } from "@/features/create/parts";
import { useCreateForm } from "@/features/create/useCreateForm";
import { usePlacesStore } from "@/stores/placesStore";
import { useTypeScale } from "@/theme";
import type { RoomSettings } from "@/types/contracts";

const flow = flowFor("live");

/** Safety net for "until I'm home": the room still ends if you never get there. */
const HOME_SAFETY_HOURS = 12;
/** Wider than a meet-up pin: home is a building, and GPS indoors drifts. */
const HOME_ARRIVAL_RADIUS_M = 100;

const TIMED_OPTIONS = [
  { value: "1", label: "1 hour", caption: "Sharing stops by itself after an hour." },
  { value: "4", label: "4 hours", caption: "Sharing stops by itself after 4 hours." },
  { value: "12", label: "12 hours", caption: "Sharing stops by itself after 12 hours." },
  { value: "none", label: "No limit", caption: "Keeps going until you stop it from the map." },
] as const;
const HOME_OPTION = {
  value: "home",
  label: "Till home",
  caption: `Stops by itself when you get home, or after ${HOME_SAFETY_HOURS} hours.`,
} as const;
type ForValue = (typeof TIMED_OPTIONS)[number]["value"] | "home";

// Share live: one question (for how long), then straight to sharing. With a
// saved Home, "Till home" stops sharing when you arrive: the late-night
// ride home, the walk back from the station.
export default function ShareLiveScreen() {
  const form = useCreateForm(flow);
  const router = useRouter();
  const ts = useTypeScale();
  const home = usePlacesStore((s) => s.saved.home);
  const [untilHome, setUntilHome] = useState(false);

  useFocusEffect(
    useCallback(() => {
      // Back from saving Home in search: pick up the new place.
      void usePlacesStore.getState().refresh();
    }, []),
  );

  // With Home saved, "Till home" takes the 12-hour slot: it ends by 12 h anyway.
  const options = home ? [HOME_OPTION, ...TIMED_OPTIONS.filter((o) => o.value !== "12")] : TIMED_OPTIONS;
  const timed: ForValue = form.hours == null ? "none" : (String(form.hours) as ForValue);
  const value: ForValue = untilHome && home ? "home" : options.some((o) => o.value === timed) ? timed : "1";
  const summary =
    value === "home" ? "Until you're home" : value === "none" ? "Until you stop" : `For ${options.find((o) => o.value === value)?.label}`;

  const choose = (v: ForValue) => {
    if (v === "home" && home) {
      setUntilHome(true);
      form.setHours(HOME_SAFETY_HOURS);
      // `own`: the trip keeps its "live location" name, not "Home".
      form.setDest({ lat: home.lat, lng: home.lng, label: "Home", own: true });
      return;
    }
    setUntilHome(false);
    form.setDest(undefined);
    form.setHours(v === "none" ? null : Number(v));
  };

  // Only you share, so the link is for watching: a friend who opens it in a
  // browser isn't asked for their own location.
  const settings: RoomSettings = {
    web_view: true,
    web_join: false,
    ...(value === "home" ? { stop_on_arrival: true, arrival_radius_m: HOME_ARRIVAL_RADIUS_M } : null),
  };

  return (
    <Screen>
      <NavHeader title={flow.title} />
      <FlowBody form={form} flow={flow} summary={summary} onCreate={() => void form.create(settings)}>
        <Choice title="Share for" options={options} value={value} onChange={choose} testID="create-live-for" />
        {home ? null : (
          <Pressable
            onPress={() => router.push({ pathname: "/search", params: { save: "home" } })}
            accessibilityRole="button"
            hitSlop={8}
            testID="create-live-set-home"
          >
            <Text style={[ts.meta, { marginTop: 4, marginBottom: 20, textDecorationLine: "underline" }]}>
              Set your Home to share until you get there
            </Text>
          </Pressable>
        )}
        <Text style={[ts.meta, { marginBottom: 20 }]}>Anyone with the link can watch, in Buds or a browser.</Text>
        <NameFields form={form} namePlaceholder={flow.nameFor("")} />
      </FlowBody>
    </Screen>
  );
}
