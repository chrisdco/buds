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
  Question,
  Steps,
  endsLabel,
  type ArrivalValue,
} from "@/features/create/parts";
import { useCreateForm } from "@/features/create/useCreateForm";

const flow = flowFor("own-way");

// Own way: nothing shared to decide up front, so the screen explains what
// happens next and lets you set just your own destination.
export default function OwnWayScreen() {
  const form = useCreateForm(flow);
  const [arrive, setArrive] = useState<ArrivalValue>("75");
  const summary = `Everyone picks their own · ${endsLabel(form.hours)}`;
  return (
    <Screen>
      <NavHeader title={flow.title} />
      <FlowBody form={form} flow={flow} summary={summary} onCreate={() => void form.create({ arrival_radius_m: Number(arrive) })}>
        <Question title="How it works">
          <Steps
            items={[
              "Share the invite with your buds",
              "Each person sets where they're going",
              "See everyone's ETA on one map",
            ]}
          />
        </Question>
        <DestinationPicker
          form={form}
          title="Where are you going?"
          optionalNote="Optional. You can set yours on the map once you're in."
        />
        <Choice title="Counts as arrived" options={ARRIVAL_OPTIONS} value={arrive} onChange={setArrive} testID="create-arrival" />
        <NameFields form={form} namePlaceholder={flow.nameFor("")} />
        <MoreOptions form={form} />
      </FlowBody>
    </Screen>
  );
}
