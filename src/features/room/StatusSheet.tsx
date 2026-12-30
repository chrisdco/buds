import { BottomSheet, Column, Text, TextInput } from "@expo/ui";
import { useState } from "react";

import { fontFamily } from "@/constants/fonts";
import { space } from "@/constants/theme";
import { useColors } from "@/theme";
import type { RoomMode } from "@/types/contracts";

import { SheetButton } from "./SheetButton";
import { StatusChips, type StatusChipItem } from "./StatusChips";
import {
  CUSTOM_MAX,
  GROUP_ORDER,
  kindsIn,
  LATE_MINS,
  STATUS_KINDS,
  statusLabel,
  topSixFor,
  type MemberStatus,
  type StatusDraft,
  type StatusKind,
} from "./statuses";

// Quick statuses (docs/next-features.md §1): six chips by mode, "More" for
// the full list and a short custom line. One tap sets it for the room;
// the active one reads "Clear". Native modal sheet, like ConfirmSheet.

type Page = "top" | "more" | "late" | "custom";

export function StatusSheet({
  open,
  mode,
  mine,
  onPick,
  onClear,
  onClose,
}: {
  open: boolean;
  mode: RoomMode | undefined;
  /** My active status, if any. */
  mine: MemberStatus | null;
  onPick: (draft: StatusDraft) => void;
  onClear: () => void;
  onClose: () => void;
}) {
  const colors = useColors();
  const [page, setPage] = useState<Page>("top");
  const [custom, setCustom] = useState("");
  // Every open starts on the six chips (reset while rendering the reopen,
  // React's pattern for state that follows a prop).
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setPage("top");
      setCustom("");
    }
  }

  const pick = (draft: StatusDraft) => {
    onClose();
    onPick(draft);
  };
  const chip = (k: StatusKind): StatusChipItem => {
    const active = mine?.k === k;
    return {
      key: k,
      label: active ? `Clear: ${statusLabel(mine!)}` : statusLabel({ k }),
      selected: active,
      testID: `status-${k}`,
      onPress: () => {
        if (active) {
          onClose();
          onClear();
        } else if (k === "late") setPage("late");
        else pick({ k });
      },
    };
  };

  const title = (text: string) => (
    <Text textStyle={{ fontSize: 22, fontWeight: "400", fontFamily: fontFamily.serif, color: colors.text }}>
      {text}
    </Text>
  );
  const groupTitle = (text: string) => (
    <Text textStyle={{ fontSize: 13, fontWeight: "600", fontFamily: fontFamily.semiBold, color: colors.textDim }}>
      {text}
    </Text>
  );
  const trimmed = custom.trim();

  return (
    <BottomSheet isPresented={open} onDismiss={onClose} testID="status-sheet" containerColor={colors.surface}>
      <Column spacing={space.sm} style={{ padding: space.md }}>
        {page === "top" && (
          <>
            {title("Tell the group")}
            <StatusChips items={topSixFor(mode).map(chip)} />
            {mine && !topSixFor(mode).includes(mine.k as StatusKind) && (
              <StatusChips
                items={[
                  {
                    key: "clear",
                    label: `Clear: ${statusLabel(mine)}`,
                    selected: true,
                    testID: "status-clear",
                    onPress: () => {
                      onClose();
                      onClear();
                    },
                  },
                ]}
              />
            )}
            <SheetButton label="More" variant="text" testID="status-more" onPress={() => setPage("more")} />
            <SheetButton label="Write your own" variant="text" testID="status-custom" onPress={() => setPage("custom")} />
          </>
        )}
        {page === "more" && (
          <>
            {title("All statuses")}
            {GROUP_ORDER.map(({ group, title: t }) => (
              <Column key={group} spacing={6}>
                {groupTitle(t)}
                <StatusChips items={kindsIn(group).map(chip)} />
              </Column>
            ))}
            <SheetButton label="Back" variant="text" onPress={() => setPage("top")} />
          </>
        )}
        {page === "late" && (
          <>
            {title(`${STATUS_KINDS.late.label} by…`)}
            <StatusChips
              items={[
                ...LATE_MINS.map((mins) => ({
                  key: String(mins),
                  label: `${mins} min`,
                  testID: `status-late-${mins}`,
                  onPress: () => pick({ k: "late", mins }),
                })),
                { key: "unsure", label: "Not sure", testID: "status-late-unsure", onPress: () => pick({ k: "late" }) },
              ]}
            />
            <SheetButton label="Back" variant="text" onPress={() => setPage("top")} />
          </>
        )}
        {page === "custom" && (
          <>
            {title("Your status")}
            <TextInput
              placeholder="At gate 3"
              autoFocus
              defaultValue=""
              onChangeText={(t) => setCustom(t.slice(0, CUSTOM_MAX))}
              onSubmitEditing={() => trimmed && pick({ k: "custom", text: trimmed })}
              testID="status-custom-input"
            />
            <Text textStyle={{ fontSize: 13, fontFamily: fontFamily.regular, color: colors.textDim }}>
              {`${trimmed.length}/${CUSTOM_MAX}`}
            </Text>
            <SheetButton
              label="Share"
              testID="status-custom-share"
              onPress={() => trimmed && pick({ k: "custom", text: trimmed })}
            />
            <SheetButton label="Back" variant="text" onPress={() => setPage("top")} />
          </>
        )}
      </Column>
    </BottomSheet>
  );
}
