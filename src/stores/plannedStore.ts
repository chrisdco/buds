import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";

import {
  addPlannedTrip,
  ASKED_EXACT_KEY,
  LEAD_CHOICES,
  getPlannedTrips,
  plannedTripId,
  removePlannedTrip,
  reminderFor,
  soonestFirst,
  type PlannedPlace,
  type PlannedTrip,
} from "@/lib/planned";
import {
  cancelPlannedReminder,
  ensureNotificationPermission,
  remindersMayBeLate,
  requestExactReminders,
  schedulePlannedReminder,
} from "@/services/notifications";
import { useSessionStore } from "@/stores/sessionStore";
import { useUiStore } from "@/stores/uiStore";

// Planned trips ("Later"): place + fire time, resident in memory, reminded
// once via a scheduled local notification. Trips save even when reminders
// are denied — the Home countdown still works, the row just says so.
interface PlannedState {
  /** Soonest first; null = not loaded yet. */
  planned: PlannedTrip[] | null;
  refresh: () => Promise<void>;
  /** Schedules + saves; double-prompt primes notifications at intent. */
  plan: (place: PlannedPlace, atMs: number, leadMin?: number) => Promise<PlannedTrip | null>;
  /** New fire time, same trip; the reminder moves with it. */
  reschedule: (id: string, atMs: number, leadMin?: number) => Promise<void>;
  /** Turns on a reminder that was off; says why when it can't. */
  remind: (id: string) => Promise<"on" | "blocked" | "failed">;
  /** Asks Android for exact times and moves the reminders already set onto them. */
  remindOnTime: () => Promise<boolean>;
  cancel: (id: string) => Promise<void>;
}

function schedule(trip: Pick<PlannedTrip, "id" | "place" | "atMs" | "leadMin">): Promise<string | null> {
  const when = reminderFor(trip.atMs, trip.leadMin ?? 0, Date.now());
  const early = when.leadMin > 0 ? LEAD_CHOICES.find((c) => c.min === when.leadMin)?.label : null;
  return schedulePlannedReminder({
    plannedId: trip.id,
    title: early ? `${trip.place.name} in ${early}` : `Time to head to ${trip.place.name}?`,
    body: "Tap to start the trip. Your destination is filled in.",
    atMs: when.atMs,
  });
}

/** Once, with the first reminder; after that the trip's page offers it. */
async function offerExactTime(): Promise<void> {
  if (!(await remindersMayBeLate()) || (await AsyncStorage.getItem(ASKED_EXACT_KEY))) return;
  await AsyncStorage.setItem(ASKED_EXACT_KEY, "1");
  const ok = await useUiStore.getState().requestConfirm({
    title: "Get reminders on time?",
    body: "To save battery, your phone can hold a reminder back by up to an hour. Turn on “Alarms & reminders” for Buds to get it on the minute.",
    confirmLabel: "Open phone settings",
    cancelLabel: "Not now",
    destructive: false,
  });
  if (ok) await usePlannedStore.getState().remindOnTime();
}

export const usePlannedStore = create<PlannedState>()((set) => ({
  planned: null,

  refresh: async () => {
    set({ planned: soonestFirst(await getPlannedTrips()) });
  },

  plan: async (place, atMs, leadMin = 0) => {
    // Double-prompt at intent (same rule as location/background priming):
    // our sheet first, OS dialog second. "Not now" still saves the trip.
    const session = useSessionStore.getState();
    let reminder = false;
    if (!session.primedNotifications) {
      session.setPrimed("notifications");
      const ok = await useUiStore.getState().requestConfirm({
        title: "Remind you when it's time?",
        body: "Buds can nudge you at the scheduled time, even with the screen off.",
        confirmLabel: "Continue",
        cancelLabel: "Not now",
        destructive: false,
      });
      if (ok) reminder = await ensureNotificationPermission();
    } else {
      reminder = await ensureNotificationPermission();
    }

    const id = plannedTripId();
    let notifId: string | null = null;
    if (reminder) {
      await offerExactTime();
      notifId = await schedule({ id, place, atMs, leadMin });
    }
    const trip: PlannedTrip = { id, place, atMs, notifId, leadMin };
    const { trips, evicted } = await addPlannedTrip(trip);
    for (const t of evicted) {
      if (t.notifId) await cancelPlannedReminder(t.notifId);
    }
    set({ planned: soonestFirst(trips) });
    return trip;
  },

  reschedule: async (id, atMs, leadMin) => {
    const trip = (await getPlannedTrips()).find((t) => t.id === id);
    if (!trip) return;
    const moved = { ...trip, atMs, leadMin: leadMin ?? trip.leadMin };
    if (trip.notifId) await cancelPlannedReminder(trip.notifId);
    // Only re-ask the OS if a reminder was on; "Not now" stays respected.
    const notifId =
      trip.notifId && (await ensureNotificationPermission())
        ? await schedule(moved)
        : null;
    const { trips } = await addPlannedTrip({ ...moved, notifId });
    set({ planned: soonestFirst(trips) });
  },

  remind: async (id) => {
    const trip = (await getPlannedTrips()).find((t) => t.id === id);
    if (!trip) return "failed";
    if (trip.notifId) return "on";
    useSessionStore.getState().setPrimed("notifications");
    if (!(await ensureNotificationPermission())) return "blocked";
    const notifId = await schedule(trip);
    if (!notifId) return "failed";
    const { trips } = await addPlannedTrip({ ...trip, notifId });
    set({ planned: soonestFirst(trips) });
    return "on";
  },

  remindOnTime: async () => {
    if (!(await requestExactReminders())) return false;
    // Android keeps the timing a reminder was set with: set them again. One
    // that has already gone off stays quiet.
    for (const trip of await getPlannedTrips()) {
      if (!trip.notifId || trip.atMs - (trip.leadMin ?? 0) * 60_000 <= Date.now()) continue;
      const notifId = await schedule(trip);
      if (!notifId) continue;
      await cancelPlannedReminder(trip.notifId);
      await addPlannedTrip({ ...trip, notifId });
    }
    set({ planned: soonestFirst(await getPlannedTrips()) });
    return true;
  },

  cancel: async (id) => {
    const current = await getPlannedTrips();
    const trip = current.find((t) => t.id === id);
    if (trip?.notifId) await cancelPlannedReminder(trip.notifId);
    set({ planned: soonestFirst(await removePlannedTrip(id)) });
  },
}));
