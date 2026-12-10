import { FilterChip, FlowRow, Text } from "@expo/ui/jetpack-compose";
import { height, testID as testTag } from "@expo/ui/jetpack-compose/modifiers";

import { fontFamily } from "@/constants/fonts";
import { useColors } from "@/theme";

import type { StatusChipItem } from "./StatusChips";

// Android: large Material filter chips that wrap, in our palette. The
// active status reads as selected.
export function StatusChips({ items }: { items: StatusChipItem[] }) {
  const colors = useColors();
  return (
    <FlowRow horizontalArrangement={{ spacedBy: 8 }} verticalArrangement={{ spacedBy: 8 }}>
      {items.map((it) => (
        <FilterChip
          key={it.key}
          selected={!!it.selected}
          onClick={it.onPress}
          modifiers={[height(44), ...(it.testID ? [testTag(it.testID)] : [])]}
          border={{ width: 1, color: it.selected ? colors.primary : colors.border }}
          colors={{
            containerColor: colors.surface,
            labelColor: colors.text,
            selectedContainerColor: colors.primary,
            selectedLabelColor: colors.onPrimary,
          }}
        >
          <FilterChip.Label>
            <Text style={{ fontSize: 15, fontFamily: fontFamily.semiBold }}>{it.label}</Text>
          </FilterChip.Label>
        </FilterChip>
      ))}
    </FlowRow>
  );
}
