import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";

import { randomId } from "@/lib/ids";
import { ASKED_EXACT_KEY } from "@/lib/planned";
import { ACTIVE_ROOM_KEY, RECENTS_KEY, getRecentRooms } from "@/lib/activeRoom";
import { askServerAgain, storedUserId, supabase } from "@/lib/supabaseClient";
import type { DistanceUnit } from "@/lib/geo";
import type { NotifyCategory } from "@/events/notifyPrefs";
import { sessionErrorMessage } from "@/lib/sessionErrors";

const NAME_KEY = "buds.displayName";
const DEVICE_KEY = "buds.deviceId";
const BG_SHARING_KEY = "buds.backgroundSharing";
const PRIMED_LOCATION_KEY = "buds.primedLocation";
const PRIMED_NOTIFICATIONS_KEY = "buds.primedNotifications";
const PRIMED_BACKGROUND_KEY = "buds.primedBackground";
const UNITS_KEY = "buds.units";
const NOTIFY_PREFS_KEY = "buds.notifyPrefs";
const AVATAR_KEY = "buds.avatar";
const PHOTO_KEY = "buds.myPhoto";
const FACE_SENT_KEY = "buds.faceSent";
const FOCUS_SHOWS_ME_KEY = "buds.focusShowsMe";
const SHOW_PAIR_KEY = "buds.showPair";
const TRIP_PREFS_KEY = "buds.tripPrefs";

/** Settings -> On a trip. */
export interface TripPrefs {
  /** Screen stays on while the trip map is open. */
  keepAwake: boolean;
  /** Alerts are spoken too. */
  voice: boolean;
  /** "Low battery" sets itself below 15%. */
  lowBattery: boolean;
  /** Hold to talk messages play by themselves. */
  talk: boolean;
}
export const DEFAULT_TRIP_PREFS: TripPrefs = { keepAwake: true, voice: false, lowBattery: false, talk: true };

export const ALL_NOTIFY_CATEGORIES: Exclude<NotifyCategory, "other">[] = [
  "arrivals",
  "separation",
  "detours",
  "reconnections",
];

export type Avatar = number | "initial" | "photo" | null;

interface SessionState {
  userId: string | null;
  displayName: string;
  deviceId: string;
  /** User opted in to sharing location with the screen off. */
  backgroundSharing: boolean;
  /** Permission priming sheets seen (double-prompt pattern). */
  primedLocation: boolean;
  primedNotifications: boolean;
  primedBackground: boolean;
  units: DistanceUnit;
  /** Route view Focus keeps your own route, drawn faintly (default on). */
  focusShowsMe: boolean;
  /** The Pair, the two little buds on quiet screens (components/Pair; default on). */
  showPair: boolean;
  /** Background OS notifications per alert category (foreground toasts always show). */
  notifyPrefs: Record<Exclude<NotifyCategory, "other">, boolean>;
  tripPrefs: TripPrefs;
  /**
   * The face you picked, shared with people you travel with
   * (features/faces/myFace.ts): a drawn face's index, "initial" for the name
   * letter, "photo", or null = the one your id gives.
   */
  avatar: Avatar;
  /** Your photo as a data: address, only while avatar is "photo". */
  photo: string | null;
  ready: boolean;
  error: string | null;
  init: () => Promise<void>;
  setDisplayName: (name: string) => void;
  /** A drawn face, your initial, or null; a photo goes away. */
  setAvatar: (avatar: Exclude<Avatar, "photo">) => void;
  setPhoto: (photo: string) => void;
  setBackgroundSharing: (enabled: boolean) => void;
  setPrimed: (key: "location" | "notifications" | "background") => void;
  setUnits: (units: DistanceUnit) => void;
  setFocusShowsMe: (on: boolean) => void;
  setShowPair: (on: boolean) => void;
  setNotifyPref: (category: NotifyCategory, enabled: boolean) => void;
  setTripPref: (key: keyof TripPrefs, on: boolean) => void;
  /** Fresh anonymous identity, keeps name + prefs. */
  resetIdentity: () => Promise<void>;
  /** Leave all known rooms, wipe local data, fresh identity. */
  wipeAllData: (leaveRooms: (roomId: string) => Promise<unknown>) => Promise<void>;
}

// Single-flight init: concurrent callers (StrictMode/remount double-invoke)
// share one run instead of racing duplicate anonymous sign-ins.
let initPromise: Promise<void> | null = null;

/** The signed-in user, renewed or created if need be. Throws without a connection. */
async function signIn(): Promise<string | null> {
  const { data, error } = await supabase.auth.getSession();
  if (data.session) return data.session.user.id;
  // Still saved means the server couldn't be reached, not that the session is
  // over (supabase-js removes it then). Signing in afresh here would make you
  // a new person and lose your place in the trip.
  if (error && (await storedUserId())) throw error;
  const fresh = await supabase.auth.signInAnonymously();
  if (fresh.error) throw fresh.error;
  return fresh.data.session?.user.id ?? null;
}

// supabase-js keeps retrying by itself; "Not connected" goes when it succeeds.
let watching = false;
function watchReconnect() {
  if (watching) return;
  watching = true;
  supabase.auth.onAuthStateChange((event, session) => {
    if (event !== "TOKEN_REFRESHED" || !session || !useSessionStore.getState().error) return;
    useSessionStore.setState({ userId: session.user.id, error: null });
  });
}

// Zero-friction identity: anonymous Supabase session + a display name typed
// at join time. No accounts, no passwords.
export const useSessionStore = create<SessionState>()((set, get) => ({
  userId: null,
  displayName: "",
  deviceId: randomId(),
  // On by default: it needs no extra permission (see backgroundTask.ts) and
  // keeping your group updated with the screen off is the point of a trip.
  backgroundSharing: true,
  primedLocation: false,
  primedNotifications: false,
  primedBackground: false,
  units: "km",
  focusShowsMe: true,
  showPair: true,
  notifyPrefs: { arrivals: true, separation: true, detours: true, reconnections: true },
  tripPrefs: DEFAULT_TRIP_PREFS,
  avatar: null,
  photo: null,
  ready: false,
  error: null,

  init: () => {
    if (get().ready && get().userId && !get().error) return Promise.resolve();
    initPromise ??= (async () => {
      if (get().error) askServerAgain();
      set({ error: null });
      try {
      const [storedName, storedDevice, storedBg, primedLoc, primedNotif, primedBg, units, prefs, storedAvatar, focusMe, pairOn, storedTrip, savedId, storedPhoto] =
        await Promise.all([
          AsyncStorage.getItem(NAME_KEY),
          AsyncStorage.getItem(DEVICE_KEY),
          AsyncStorage.getItem(BG_SHARING_KEY),
          AsyncStorage.getItem(PRIMED_LOCATION_KEY),
          AsyncStorage.getItem(PRIMED_NOTIFICATIONS_KEY),
          AsyncStorage.getItem(PRIMED_BACKGROUND_KEY),
          AsyncStorage.getItem(UNITS_KEY),
          AsyncStorage.getItem(NOTIFY_PREFS_KEY),
          AsyncStorage.getItem(AVATAR_KEY),
          AsyncStorage.getItem(FOCUS_SHOWS_ME_KEY),
          AsyncStorage.getItem(SHOW_PAIR_KEY),
          AsyncStorage.getItem(TRIP_PREFS_KEY),
          storedUserId(),
          AsyncStorage.getItem(PHOTO_KEY),
        ]);

      let deviceId = storedDevice;
      if (!deviceId) {
        deviceId = randomId();
        await AsyncStorage.setItem(DEVICE_KEY, deviceId);
      }

      watchReconnect();
      // Signed in before: open as that person now and check with the server
      // behind the screen. Only a first launch has to wait for it.
      const userId = savedId ?? (await signIn());

      let notifyPrefs = get().notifyPrefs;
      try {
        const parsed = prefs
          ? (JSON.parse(prefs) as Partial<Record<Exclude<NotifyCategory, "other">, boolean>>)
          : null;
        if (parsed) {
          notifyPrefs = { ...notifyPrefs };
          for (const c of ALL_NOTIFY_CATEGORIES) {
            if (typeof parsed[c] === "boolean") notifyPrefs[c] = parsed[c] as boolean;
          }
        }
      } catch {
        // Corrupt prefs fall back to all-on.
      }

      const tripPrefs = { ...DEFAULT_TRIP_PREFS };
      try {
        const parsed = storedTrip ? (JSON.parse(storedTrip) as Partial<TripPrefs>) : null;
        for (const k of Object.keys(tripPrefs) as (keyof TripPrefs)[]) {
          if (typeof parsed?.[k] === "boolean") tripPrefs[k] = parsed[k];
        }
      } catch {
        // Corrupt prefs fall back to the defaults.
      }

      // Avatar: "initial" or a peep face index; anything else = auto hash.
      // Clamp out-of-range indices (older builds could persist any number):
      // without this the picker would show no selection.
      let avatar: Avatar = null;
      if (storedAvatar === "initial") {
        avatar = "initial";
      } else if (storedAvatar === "photo" && storedPhoto) {
        avatar = "photo";
      } else if (storedAvatar != null && /^\d+$/.test(storedAvatar)) {
        const n = Number(storedAvatar);
        avatar = Number.isInteger(n) && n >= 0 && n < 7 ? n : null;
      }

      set({
        userId,
        displayName: storedName ?? "",
        deviceId,
        backgroundSharing: storedBg !== "0",
        primedLocation: primedLoc === "1",
        primedNotifications: primedNotif === "1",
        primedBackground: primedBg === "1",
        units: units === "mi" ? "mi" : "km",
        focusShowsMe: focusMe !== "0",
        showPair: pairOn !== "0",
        notifyPrefs,
        tripPrefs,
        avatar,
        photo: avatar === "photo" ? storedPhoto : null,
        ready: true,
        error: userId ? null : sessionErrorMessage(null),
      });
      if (savedId) {
        const id = await signIn();
        if (id !== savedId) set({ userId: id });
      }
    } catch (e) {
      console.warn("session init failed", e);
      set({ ready: true, error: sessionErrorMessage(e) });
    } finally {
      initPromise = null;
    }
    })();
    return initPromise;
  },

  setDisplayName: (name) => {
    set({ displayName: name });
    void AsyncStorage.setItem(NAME_KEY, name);
  },

  setAvatar: (avatar) => {
    set({ avatar, photo: null });
    void AsyncStorage.removeItem(PHOTO_KEY);
    if (avatar === null) {
      void AsyncStorage.removeItem(AVATAR_KEY);
    } else {
      void AsyncStorage.setItem(AVATAR_KEY, String(avatar));
    }
  },

  setPhoto: (photo) => {
    set({ avatar: "photo", photo });
    void AsyncStorage.multiSet([
      [PHOTO_KEY, photo],
      [AVATAR_KEY, "photo"],
    ]);
  },

  setBackgroundSharing: (enabled) => {
    set({ backgroundSharing: enabled });
    void AsyncStorage.setItem(BG_SHARING_KEY, enabled ? "1" : "0");
  },

  setPrimed: (key) => {
    const storageKey =
      key === "location"
        ? PRIMED_LOCATION_KEY
        : key === "notifications"
          ? PRIMED_NOTIFICATIONS_KEY
          : PRIMED_BACKGROUND_KEY;
    const stateKey =
      key === "location" ? "primedLocation" : key === "notifications" ? "primedNotifications" : "primedBackground";
    set({ [stateKey]: true });
    void AsyncStorage.setItem(storageKey, "1");
  },

  setUnits: (units) => {
    set({ units });
    void AsyncStorage.setItem(UNITS_KEY, units);
  },

  setFocusShowsMe: (focusShowsMe) => {
    set({ focusShowsMe });
    void AsyncStorage.setItem(FOCUS_SHOWS_ME_KEY, focusShowsMe ? "1" : "0");
  },

  setShowPair: (showPair) => {
    set({ showPair });
    void AsyncStorage.setItem(SHOW_PAIR_KEY, showPair ? "1" : "0");
  },

  setNotifyPref: (category, enabled) => {
    const notifyPrefs = { ...get().notifyPrefs, [category]: enabled };
    set({ notifyPrefs });
    void AsyncStorage.setItem(NOTIFY_PREFS_KEY, JSON.stringify(notifyPrefs));
  },

  setTripPref: (key, on) => {
    const tripPrefs = { ...get().tripPrefs, [key]: on };
    set({ tripPrefs });
    void AsyncStorage.setItem(TRIP_PREFS_KEY, JSON.stringify(tripPrefs));
  },

  resetIdentity: async () => {
    await initPromise;
    await supabase.auth.signOut();
    const { data, error } = await supabase.auth.signInAnonymously();
    if (error) {
      // Signed out with nobody signed in: drop the old id so init() runs
      // again (Home's "Not connected" row) instead of calling itself ready.
      set({ userId: null, error: sessionErrorMessage(error) });
      throw error;
    }
    set({ userId: data.session?.user.id ?? null, error: null });
  },

  wipeAllData: async (leaveRooms) => {
    await initPromise;
    const recents = await getRecentRooms();
    for (const r of recents) {
      try {
        await leaveRooms(r.id);
      } catch {
        // Best-effort: rooms may be ended or unreachable.
      }
    }
    await supabase.auth.signOut();
    await AsyncStorage.multiRemove([
      NAME_KEY,
      DEVICE_KEY,
      BG_SHARING_KEY,
      PRIMED_LOCATION_KEY,
      PRIMED_NOTIFICATIONS_KEY,
      PRIMED_BACKGROUND_KEY,
      ASKED_EXACT_KEY,
      UNITS_KEY,
      NOTIFY_PREFS_KEY,
      AVATAR_KEY,
      PHOTO_KEY,
      FACE_SENT_KEY,
      SHOW_PAIR_KEY,
      TRIP_PREFS_KEY,
      FOCUS_SHOWS_ME_KEY,
      ACTIVE_ROOM_KEY,
      RECENTS_KEY,
    ]);
    const { data, error } = await supabase.auth.signInAnonymously();
    if (error) {
      set({ userId: null, error: sessionErrorMessage(error) });
      throw error;
    }
    set({
      userId: data.session?.user.id ?? null,
      displayName: "",
      deviceId: randomId(),
      backgroundSharing: true,
      primedLocation: false,
      primedNotifications: false,
      primedBackground: false,
      units: "km",
      notifyPrefs: { arrivals: true, separation: true, detours: true, reconnections: true },
      tripPrefs: DEFAULT_TRIP_PREFS,
      avatar: null,
      photo: null,
      showPair: true,
      focusShowsMe: true,
    });
    await AsyncStorage.setItem(DEVICE_KEY, get().deviceId);
  },
}));
