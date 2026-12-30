import { useState } from "react";

import { NavHeader } from "@/components/layout";
import { Screen } from "@/components/ui";
import { EVENT_HOUR_OPTIONS } from "@/features/event/itinerary";
import { flowFor } from "@/features/create/flows";
import {
  ARRIVAL_OPTIONS,
  Choice,
  DestinationPicker,
  FlowBody,
  MoreOptions,
  NameFields,
  Steps,
  endsLabel,
  type ArrivalValue,
} from "@/features/create/parts";
import { useCreateForm } from "@/features/create/useCreateForm";

const flow = flowFor("event");
const HOURS = EVENT_HOUR_OPTIONS.map((h) => ({ label: `${h}h`, hours: h }));

// Event (docs/next-features.md §4, E1): the question is "where first".
// Further stops are added in the room, as the day goes.
export default function EventScreen() {
  const form = useCreateForm(flow);
  const [arrive, setArrive] = useState<ArrivalValue>("75");
  const summary = `${form.dest ? `First stop: ${form.dest.label}` : "Pick the first stop"} · ${endsLabel(form.hours)}`;
  return (
    <Screen>
      <NavHeader title={flow.title} />
      <FlowBody form={form} flow={flow} summary={summary} onCreate={() => void form.create({ arrival_radius_m: Number(arrive) })}>
        <DestinationPicker
          form={form}
          title="Where's the first stop?"
          meetHere
          optionalNote="Needed to start. Add the rest of the day once it's started."
        />
        <Steps
          items={[
            "Everyone joins once, for the whole event.",
            "Add stops as the day goes: lunch, the venue, the hotel.",
            "Tap Next stop and everyone's route moves on.",
          ]}
        />
        <Choice
          title="Counts as arrived"
          options={ARRIVAL_OPTIONS}
          value={arrive}
          onChange={setArrive}
          testID="create-arrival"
        />
        <NameFields form={form} namePlaceholder={flow.nameFor("")} />
        <MoreOptions form={form} hourOptions={HOURS} />
      </FlowBody>
    </Screen>
  );
}
