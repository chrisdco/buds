import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { ScrollView, Text, View } from "react-native";

import { fitWidth } from "@/components/illustrations/scene";
import { ListRow, NavHeader, SelectableRow, StickyFooter } from "@/components/layout";
import { icons } from "@/components/Symbol";
import { Button, ErrorText, Screen, TextField } from "@/components/ui";
import { radius, space } from "@/constants/theme";
import { useSessionStore } from "@/stores/sessionStore";
import { makeStyles, useTypeScale } from "@/theme";
import type { RoomSettings } from "@/types/contracts";

import { flowFor, type FlowSlug } from "./flows";
import { endsLabel } from "./parts";
import { useCreateForm } from "./useCreateForm";

// "How are you going?": the step after picking a place, like Uber's ride
// list. The place is known, so the kind of trip is the only question left;
// everything else has a default and sits behind "Trip details".

/** The three ways to go, with the settings each flow's own form starts on. */
export const WAYS: { slug: FlowSlug; title: string; blurb: string; settings: RoomSettings }[] = [
  {
    slug: "meet",
    title: "Meet there",
    blurb: "Everyone comes their own way. See who's close.",
    settings: { arrival_radius_m: 75 },
  },
  {
    slug: "convoy",
    title: "Drive together",
    blurb: "Follow one car. Know when someone falls behind.",
    settings: { separation_alert_m: 500 },
  },
  {
    slug: "group",
    title: "Stay close",
    blurb: "For rides, walks and crowds. Know when someone drifts off.",
    settings: { formation_radius_m: 200 },
  },
];

const ART = 56;

export function GoTogether({ place }: { place: string }) {
  const styles = useStyles();
  const ts = useTypeScale();
  const router = useRouter();
  const raw = useLocalSearchParams<Record<string, string>>();
  const [slug, setSlug] = useState<FlowSlug>("meet");
  const [more, setMore] = useState(false);
  const way = WAYS.find((w) => w.slug === slug) ?? WAYS[0];
  const form = useCreateForm(flowFor(slug));

  const openForm = (to: FlowSlug) => router.push({ pathname: `/create/${to}` as never, params: raw });

  return (
    <Screen>
      <NavHeader title={place} />
      <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <Text style={[ts.section, styles.title]} accessibilityRole="header">
          How are you going?
        </Text>
        <View accessibilityRole="radiogroup">
          {WAYS.map((w) => {
            const Art = flowFor(w.slug).art;
            return (
              <SelectableRow
                key={w.slug}
                title={w.title}
                meta={w.blurb}
                selected={w.slug === slug}
                a11yLabel={`${w.title}. ${w.blurb}`}
                testID={`go-${w.slug}`}
                leading={
                  <View style={styles.art}>
                    <Art width={fitWidth(Art, ART * 0.82, ART * 0.82)} />
                  </View>
                }
                onPress={() => {
                  setSlug(w.slug);
                  if (!raw.duration) form.setHours(flowFor(w.slug).defaultHours);
                }}
              />
            );
          })}
        </View>
        {form.askName && (
          <View style={styles.name}>
            <Text style={[ts.rowTitle, styles.nameTitle]}>Your name</Text>
            <TextField
              value={form.displayName}
              onChangeText={(t) => useSessionStore.getState().setDisplayName(t)}
              placeholder="Your buds see this name"
              maxLength={24}
              autoCapitalize="words"
              returnKeyType="done"
              accessibilityLabel="Your name"
              testID="create-your-name"
            />
          </View>
        )}
        <View style={styles.rows}>
          <ListRow
            icon={icons.settings}
            title="Trip details"
            sub="Name, end time and alerts"
            chevron
            divider
            testID="go-details"
            onPress={() => openForm(slug)}
          />
          {more ? (
            <>
              <ListRow
                icon={icons.calendar}
                title="Several stops"
                sub="A day out, one place after another"
                chevron
                divider
                testID="go-event"
                onPress={() => openForm("event")}
              />
              <ListRow
                icon={icons.pin}
                title="Different places"
                sub="Everyone has their own destination"
                chevron
                testID="go-own-way"
                onPress={() => openForm("own-way")}
              />
            </>
          ) : (
            <ListRow
              icon={icons.expand}
              title="More ways to go"
              sub="Several stops, or different places"
              testID="go-more"
              onPress={() => setMore(true)}
            />
          )}
        </View>
      </ScrollView>
      <StickyFooter summary={form.error ? null : `Starts now · ${endsLabel(form.hours)}`}>
        <ErrorText>{form.error}</ErrorText>
        <Button
          label="Start and invite"
          busy={form.busy}
          testID="create-submit"
          onPress={() => void form.create(way.settings)}
        />
      </StickyFooter>
    </Screen>
  );
}

const useStyles = makeStyles((colors) => ({
  title: { marginTop: space.sm, marginBottom: space.md },
  art: {
    width: ART,
    height: ART,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  name: { marginTop: space.lg },
  nameTitle: { marginBottom: space.sm },
  rows: { marginTop: space.lg },
}));
