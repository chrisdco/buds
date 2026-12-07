import { NavHeader } from "@/components/layout";
import { Screen } from "@/components/ui";
import { flowFor } from "@/features/create/flows";
import { Choice, FlowBody, NameFields } from "@/features/create/parts";
import { useCreateForm } from "@/features/create/useCreateForm";

const flow = flowFor("live");

const FOR_OPTIONS = [
  { value: "1", label: "1 hour", caption: "Sharing stops by itself after an hour." },
  { value: "4", label: "4 hours", caption: "Sharing stops by itself after 4 hours." },
  { value: "12", label: "12 hours", caption: "Sharing stops by itself after 12 hours." },
  { value: "none", label: "No limit", caption: "Keeps going until you stop it from the map." },
] as const;
type ForValue = (typeof FOR_OPTIONS)[number]["value"];

// Share live: one question (for how long), then straight to sharing.
export default function ShareLiveScreen() {
  const form = useCreateForm(flow);
  const value: ForValue = form.hours == null ? "none" : (String(form.hours) as ForValue);
  const current = FOR_OPTIONS.some((o) => o.value === value) ? value : "1";
  const label = FOR_OPTIONS.find((o) => o.value === current)?.label ?? "";
  const summary = current === "none" ? "Until you stop" : `For ${label}`;
  return (
    <Screen>
      <NavHeader title={flow.title} />
      <FlowBody form={form} flow={flow} summary={summary} onCreate={() => void form.create()}>
        <Choice
          title="Share for"
          options={FOR_OPTIONS}
          value={current}
          onChange={(v) => form.setHours(v === "none" ? null : Number(v))}
          testID="create-live-for"
        />
        <NameFields form={form} namePlaceholder={flow.nameFor("")} />
      </FlowBody>
    </Screen>
  );
}
