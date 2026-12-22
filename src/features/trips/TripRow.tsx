import { useRouter } from "expo-router";

import { ListRow } from "@/components/layout";
import { AvatarStack } from "@/features/trips/AvatarStack";
import { SwipeToDelete } from "@/features/trips/SwipeToDelete";
import { TripIcon } from "@/features/trips/TripIcon";
import type { ActiveRoomRef } from "@/lib/activeRoom";
import { budsLabel, shortDate } from "@/lib/tripHistory";
import { MODE_OPTIONS } from "@/modes/modeOptions";
import { useRecentsStore } from "@/stores/recentsStore";
import { useUiStore } from "@/stores/uiStore";

/** Asks first: the long-press has no red button to show what it does. */
async function confirmRemove(id: string, name: string): Promise<void> {
  const ok = await useUiStore.getState().requestConfirm({
    title: `Remove ${name}?`,
    body: "It leaves your trip history on this device. Your buds aren't affected.",
    confirmLabel: "Remove",
    destructive: true,
  });
  if (ok) await useRecentsStore.getState().remove(id);
}

/**
 * One past trip, the same on the Trips tab and All trips: where it went,
 * when and with whom. Tap for its detail; swipe left (or long-press) to
 * remove it from this phone's history.
 */
export function TripRow({ trip, nowMs, divider }: { trip: ActiveRoomRef; nowMs: number; divider: boolean }) {
  const router = useRouter();
  const mode = MODE_OPTIONS.find((m) => m.id === trip.mode);
  const where = trip.destLabel ? `to ${trip.destLabel}` : (mode?.label ?? null);
  const who = budsLabel(trip.buds);
  return (
    <SwipeToDelete
      label="Remove"
      testID={`trips-remove-${trip.code}`}
      onDelete={() => void useRecentsStore.getState().remove(trip.id)}
    >
      <ListRow
        leading={<TripIcon emoji={trip.emoji} mode={trip.mode} />}
        title={trip.name}
        sub={[shortDate(trip.lastAtMs, nowMs), where].filter(Boolean).join(" · ") || null}
        divider={divider}
        chevron
        a11yLabel={`${trip.name}${who ? `, ${who}` : ""}`}
        a11yHint="Opens trip details"
        testID={`trips-open-${trip.code}`}
        onPress={() => router.push(`/trip/${trip.id}`)}
        trailing={<AvatarStack buds={trip.buds ?? []} size={24} />}
        onLongPress={() => void confirmRemove(trip.id, trip.name)}
      />
    </SwipeToDelete>
  );
}
