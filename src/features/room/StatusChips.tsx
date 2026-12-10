import { Button, Column } from "@expo/ui";

export interface StatusChipItem {
  key: string;
  label: string;
  selected?: boolean;
  testID?: string;
  onPress: () => void;
}

// iOS / default: one native button per chip. The Android twin
// (StatusChips.android.tsx) lays out Material chips in a wrapping row.
export function StatusChips({ items }: { items: StatusChipItem[] }) {
  return (
    <Column spacing={8}>
      {items.map((it) => (
        <Button
          key={it.key}
          label={it.label}
          variant={it.selected ? "filled" : "outlined"}
          testID={it.testID}
          onPress={it.onPress}
        />
      ))}
    </Column>
  );
}
