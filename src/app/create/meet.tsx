import { useState } from "react";

import { NavHeader } from "@/components/layout";
import { Screen } from "@/components/ui";
import { flowFor } from "@/features/create/flows";
import {
  ARRIVAL_OPTIONS,
  Choice,
  DestinationPicker,
  FlowBody,
  MoreOptions,
  NameFields,
  endsLabel,
  type ArrivalValue,
} from "@/features/create/parts";
import { useCreateForm } from "@/features/create/useCreateForm";

const flow = flowFor("meet");

// Meet up: the question is "where". Everything else has a default.
export default function MeetUpScreen() {
  const form = useCreateForm(flow);
  const [arrive, setArrive] = useState<ArrivalValue>("75");
  const summary = `${form.dest ? form.dest.label : "Pin it later"} · ${endsLabel(form.hours)}`;
  return (
    <Screen>
      <NavHeader title={flow.title} />
      <FlowBody form={form} flow={flow} summary={summary} onCreate={() => void form.create({ arrival_radius_m: Number(arrive) })}>
        <DestinationPicker
          form={form}
          title="Where are you meeting?"
          meetHere
          optionalNote="Not sure yet? Create it now and drop the pin on the map later."
        />
        <Choice
          title="Counts as arrived"
          options={ARRIVAL_OPTIONS}
          value={arrive}
          onChange={setArrive}
          testID="create-arrival"
        />
        <NameFields form={form} namePlaceholder={flow.nameFor("")} />
        <MoreOptions form={form} />
      </FlowBody>
    </Screen>
  );
}
