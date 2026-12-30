import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

import type { LocalAlert } from "@/events/alertEngine";
import { showWhileOpen } from "@/services/push";

// Local (on-device) notifications for alerts that fire while the app is
// backgrounded. The alert engine already dedupes per episode; the gate below
// is belt-and-suspenders against the same id firing twice in quick succession
// (e.g. a foreground toast immediately followed by a backgrounded re-eval).

// Android settings list these by name, so each can be silenced alone. The
// push function (supabase/functions/push) names the last two.
const CHANNELS = {
  alerts: "buds-alerts",
  sos: "buds-sos",
  invites: "buds-invites",
} as const;
const DEDUP_WINDOW_MS = 30_000;

// Module-scope handler: present every notification that reaches the OS.
// Foreground suppression happens upstream — alert/SOS paths only call
// notifyAlert() while backgrounded (toasts/banners cover the foreground) —
// so the only foreground arrivals are planned-trip reminders, which should
// show, and pushes (services/push.ts decides).
Notifications.setNotificationHandler({
  handleNotification: async (notification) => {
    const show = showWhileOpen(notification.request.content.data);
    return { shouldShowBanner: show, shouldShowList: show, shouldPlaySound: false, shouldSetBadge: false };
  },
});

// Tri-state cache: null = not checked yet this process. Lets alerts reach
// users who never went through a prompt path this session (spectators, a
// cold headless start) without ever prompting from a background path.
let permissionReady: boolean | null = null;

async function hasNotificationPermission(): Promise<boolean> {
  if (permissionReady === true) return true;
  try {
    permissionReady = (await Notifications.getPermissionsAsync()).granted;
  } catch {
    permissionReady = false;
  }
  return permissionReady;
}

export async function setupNotifications(): Promise<void> {
  if (Platform.OS === "android") {
    try {
      await Promise.all([
        Notifications.setNotificationChannelAsync(CHANNELS.alerts, {
          name: "Trip alerts",
          importance: Notifications.AndroidImportance.DEFAULT,
          vibrationPattern: [0, 200, 150, 200],
        }),
        Notifications.setNotificationChannelAsync(CHANNELS.sos, {
          name: "SOS",
          description: "Someone on your trip needs help",
          importance: Notifications.AndroidImportance.MAX,
          vibrationPattern: [0, 400, 200, 400, 200, 400],
        }),
        Notifications.setNotificationChannelAsync(CHANNELS.invites, {
          name: "Invites",
          description: "A bud invited you to a trip",
          importance: Notifications.AndroidImportance.HIGH,
        }),
      ]);
    } catch {
      // channel setup is best-effort
    }
  }
}

export async function ensureNotificationPermission(): Promise<boolean> {
  try {
    const current = await Notifications.getPermissionsAsync();
    if (current.granted) {
      permissionReady = true;
      return true;
    }
    if (!current.canAskAgain) return false;
    const requested = await Notifications.requestPermissionsAsync({
      ios: { allowAlert: true, allowBadge: false, allowSound: true },
    });
    permissionReady = requested.granted;
    return requested.granted;
  } catch {
    return false;
  }
}

/**
 * Pure: decides whether an alert id should fire a notification now, given the
 * last-fired timestamps. Returns the updated map (immutable) so callers can
 * keep it in module state. Exported for tests.
 */
export function shouldNotify(
  fired: Record<string, number>,
  id: string,
  nowMs: number,
  windowMs: number = DEDUP_WINDOW_MS,
): { fire: boolean; fired: Record<string, number> } {
  const last = fired[id];
  if (last != null && nowMs - last < windowMs) {
    return { fire: false, fired };
  }
  return { fire: true, fired: { ...fired, [id]: nowMs } };
}

let firedAt: Record<string, number> = {};

/** Fires a local notification for an alert, honoring the dedup gate. */
export async function notifyAlert(alert: LocalAlert): Promise<void> {
  // Re-checked while not granted: the user may have flipped it in OS
  // settings since; the check is a cheap native read, never a prompt.
  if (!(await hasNotificationPermission())) return;
  const decision = shouldNotify(firedAt, alert.id, Date.now());
  if (!decision.fire) return;
  firedAt = decision.fired;
  try {
    await Notifications.scheduleNotificationAsync({
      // The id is also what replaces: the server's push of the same SOS.
      identifier: alert.id,
      content: { title: alert.title, body: alert.body },
      // Now, on its own channel. Without one Android files it under
      // "Miscellaneous", with a different sound and no name.
      trigger: Platform.OS === "android" ? { channelId: alert.id.startsWith("sos-") ? CHANNELS.sos : CHANNELS.alerts } : null,
    });
  } catch {
    // notifications are non-critical
  }
}

/**
 * Whether Android may hold a reminder back (up to an hour, to save battery)
 * and Buds can ask it not to. False on builds older than the permission.
 */
export async function remindersMayBeLate(): Promise<boolean> {
  try {
    const exact = await Notifications.getExactAlarmPermissionsAsync();
    return !exact.granted && exact.canAskAgain;
  } catch {
    return false;
  }
}

/** Opens Android's "Alarms & reminders" page for Buds; answers once you're back. */
export async function requestExactReminders(): Promise<boolean> {
  try {
    return (await Notifications.requestExactAlarmPermissionsAsync()).granted;
  } catch {
    return false;
  }
}

/**
 * Planned-trip reminder ("Later"): fires once at `atMs`, tapping it deep
 * into create-with-destination via `plannedId`. Returns the notification
 * identifier for later cancellation, or null when unscheduled.
 */
export async function schedulePlannedReminder(args: {
  plannedId: string;
  title: string;
  body: string;
  atMs: number;
}): Promise<string | null> {
  if (args.atMs <= Date.now()) return null;
  try {
    return await Notifications.scheduleNotificationAsync({
      content: {
        title: args.title,
        body: args.body,
        data: { plannedId: args.plannedId },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: new Date(args.atMs),
      },
    });
  } catch {
    return null;
  }
}

let reminderQueue: Promise<void> = Promise.resolve();

/**
 * The one reminder kept under a fixed `id` (event legs): setting it again
 * replaces it, even one a previous run of the app left behind; null clears
 * it. A random id per call left a copy behind each time the app was killed.
 */
export function setLocalReminder(
  id: string,
  reminder: { title: string; body: string; atMs: number } | null,
): Promise<void> {
  // In order: a clear must never land after the set that followed it.
  reminderQueue = reminderQueue.then(async () => {
    try {
      if (!reminder || reminder.atMs <= Date.now() || !(await hasNotificationPermission())) {
        await Notifications.cancelScheduledNotificationAsync(id);
        return;
      }
      await Notifications.scheduleNotificationAsync({
        identifier: id,
        content: { title: reminder.title, body: reminder.body },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(reminder.atMs) },
      });
    } catch {
      // Reminders are non-critical.
    }
  });
  return reminderQueue;
}
export async function cancelPlannedReminder(notifId: string): Promise<void> {
  try {
    await Notifications.cancelScheduledNotificationAsync(notifId);
  } catch {
    // Already fired or gone — the prune pass covers it.
  }
}
