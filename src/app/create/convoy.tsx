import { useState } from "react";

import { ListRow, NavHeader } from "@/components/layout";
import { icons } from "@/components/Symbol";
import { Screen } from "@/components/ui";
import { flowFor } from "@/features/create/flows";
import { Choice, DestinationPicker, FlowBody, MoreOptions, NameFields, Question, endsLabel } from "@/features/create/parts";
import { useCreateForm } from "@/features/create/useCreateForm";

const flow = flowFor("convoy");

const GAP_OPTIONS = [
  { value: "250", label: "250 m", caption: "City streets: flags small gaps at lights and turns." },
  { value: "500", label: "500 m", caption: "Most drives: a block or two behind is normal." },
  { value: "1000", label: "1 km", caption: "Highways: room to overtake without false alarms." },
  { value: "2000", label: "2 km", caption: "Long highway runs: only real splits get flagged." },
] as const;

// Convoy: who leads, and how far behind is too far.
export default function ConvoyScreen() {
  const form = useCreateForm(flow);
  const [gap, setGap] = useState<(typeof GAP_OPTIONS)[number]["value"]>("500");
  const gapLabel = GAP_OPTIONS.find((g) => g.value === gap)?.label ?? "";
  const summary = `You lead · alert at ${gapLabel} · ${endsLabel(form.hours)}`;
  return (
    <Screen>
      <NavHeader title={flow.title} />
      <FlowBody form={form} flow={flow} summary={summary} onCreate={() => void form.create({ separation_alert_m: Number(gap) })}>
        <Question title="Who's leading?">
          <ListRow
            icon={icons.star}
            title="You lead"
            sub="You can hand it over later"
            testID="create-leader"
          />
        </Question>
        <Choice title="Warn when someone falls behind by" options={GAP_OPTIONS} value={gap} onChange={setGap} testID="create-gap" />
        <DestinationPicker
          form={form}
          title="Where are you headed?"
          optionalNote="Optional. Everyone follows you either way; a destination adds your ETA."
        />
        <NameFields form={form} namePlaceholder={flow.nameFor("")} />
        <MoreOptions form={form} />
      </FlowBody>
    </Screen>
  );
}
