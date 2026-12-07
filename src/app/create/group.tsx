import { useState } from "react";

import { NavHeader } from "@/components/layout";
import { Screen } from "@/components/ui";
import { flowFor } from "@/features/create/flows";
import { Choice, DestinationPicker, FlowBody, MoreOptions, NameFields, endsLabel } from "@/features/create/parts";
import { useCreateForm } from "@/features/create/useCreateForm";

const flow = flowFor("group");

const SPREAD_OPTIONS = [
  { value: "100", label: "100 m", caption: "Tight: a festival, market or theme park." },
  { value: "200", label: "200 m", caption: "Walking pace: a hike or a city walk." },
  { value: "500", label: "500 m", caption: "Spread out: cycling or a long trail." },
  { value: "1000", label: "1 km", caption: "On the road: bikes or cars travelling together." },
] as const;

// Stay together: the question is "how close". A destination is optional.
export default function StayTogetherScreen() {
  const form = useCreateForm(flow);
  const [spread, setSpread] = useState<(typeof SPREAD_OPTIONS)[number]["value"]>("200");
  const spreadLabel = SPREAD_OPTIONS.find((s) => s.value === spread)?.label ?? "";
  const summary = `Stay within ${spreadLabel} · ${endsLabel(form.hours)}`;
  return (
    <Screen>
      <NavHeader title={flow.title} />
      <FlowBody form={form} flow={flow} summary={summary} onCreate={() => void form.create({ formation_radius_m: Number(spread) })}>
        <Choice
          title="How close should everyone stay?"
          options={SPREAD_OPTIONS}
          value={spread}
          onChange={setSpread}
          testID="create-spread"
        />
        <DestinationPicker
          form={form}
          title="Heading somewhere?"
          optionalNote="Optional. Add one for ETAs, or just wander."
        />
        <NameFields form={form} namePlaceholder={flow.nameFor("")} />
        <MoreOptions form={form} />
      </FlowBody>
    </Screen>
  );
}
