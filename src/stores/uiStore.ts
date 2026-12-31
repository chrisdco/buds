import { create } from "zustand";

import type { LocalAlert } from "@/events/alertEngine";
import type { Lens } from "@/modes/lenses";

export interface ToastItem extends LocalAlert {
  key: string;
  atMs: number;
}

type CameraMode = "auto" | "manual";

export interface ConfirmRequest {
  title: string;
  body?: string;
  confirmLabel: string;
  /** Defaults to "Cancel". Priming sheets say "Not now". null: one button (a notice). */
  cancelLabel?: string | null;
  destructive: boolean;
  /**
   * Survives the room teardown reset: for a notice shown as you leave a
   * room ("The host removed you"), which the teardown would otherwise close.
   */
  keepOnReset?: boolean;
}

/** Destination picked in search, awaiting map adjust + confirm on the map. */
export interface DestDraft {
  lat: number;
  lng: number;
  label: string;
}

/** In-app guidance target: your destination, or a bud's live position. */
export type NavTarget = { kind: "dest" } | { kind: "member"; userId: string };

interface UiState {
  toasts: ToastItem[];
  cameraMode: CameraMode;
  /** Camera focus set: members the map frames. Empty = strategy default;
  one = follow; several = fit. Toggled from map markers, set from detail. */
  focusUserIds: string[];
  /** Route-view lens picked in this room; null = the mode default. */
  lens: Lens | null;
  /** When the user last dragged the map (0 = never): a lens switch inside
  the hold window leaves the camera alone (docs/route-view.md 5.2). */
  lastPanAtMs: number;
  /** A lens switch skipped the camera move; show the Re-center pill. */
  recenterHint: boolean;
  /** Long-press member menu ("Only them", ...); null when closed. */
  memberActionsFor: string | null;
  /** Active native confirm dialog (ConfirmSheet); null when closed. */
  confirm: ConfirmRequest | null;
  /** Search/long-press pick waiting for adjust + confirm; null when idle. */
  destDraft: DestDraft | null;
  /** Place picked on /search for a create flow (search?pick=1); taken once. */
  createPick: DestDraft | null;
  /** Room just created here: its map opens the invite once, then clears this. */
  freshRoom: string | null;
  /** Active in-app navigation; null when not navigating. */
  nav: NavTarget | null;
  /** Ride along: the camera sits behind this person (you or a bud); null when off. */
  rideWith: string | null;
  setRideWith: (userId: string | null) => void;
  /** Start (heading-up follow camera) or end in-app navigation. */
  setNav: (nav: NavTarget | null) => void;
  setDestDraft: (draft: DestDraft | null) => void;
  setCreatePick: (pick: DestDraft | null) => void;
  setFreshRoom: (id: string | null) => void;
  pushAlerts: (alerts: LocalAlert[]) => void;
  dismissToast: (key: string) => void;
  setCameraMode: (mode: CameraMode) => void;
  setFocusUserIds: (userIds: string[]) => void;
  setLens: (lens: Lens | null) => void;
  /** User dragged the map: manual camera, stamp the pan time. */
  markUserPan: () => void;
  /**
   * Pick a lens (clears focus). The camera re-frames for it unless the
   * user panned within PAN_HOLD_MS; then the Re-center pill shows instead.
   */
  pickLens: (lens: Lens) => void;
  setRecenterHint: (on: boolean) => void;
  setMemberActionsFor: (userId: string | null) => void;
  toggleFocusUserId: (userId: string) => void;
  /**
   * Native replacement for Alert.alert confirms. Resolves true on confirm,
   * false on dismiss/cancel. A pending request is resolved false when
   * replaced or on reset, so callers never hang.
   */
  requestConfirm: (req: ConfirmRequest) => Promise<boolean>;
  resolveConfirm: (confirmed: boolean) => void;
  reset: () => void;
}

/** How long after a pan a lens switch keeps its hands off the camera. */
export const PAN_HOLD_MS = 10_000;

let confirmResolve: ((confirmed: boolean) => void) | null = null;

export const useUiStore = create<UiState>()((set, get) => ({
  toasts: [],
  cameraMode: "auto",
  focusUserIds: [],
  lens: null,
  lastPanAtMs: 0,
  recenterHint: false,
  memberActionsFor: null,
  confirm: null,
  destDraft: null,
  createPick: null,
  freshRoom: null,
  nav: null,
  rideWith: null,

  pushAlerts: (alerts) => {
    if (alerts.length === 0) return;
    const atMs = Date.now();
    const items = alerts.map((a) => ({ ...a, key: `${a.id}:${atMs}`, atMs }));
    // keep at most 3 visible
    set({ toasts: [...get().toasts, ...items].slice(-3) });
  },

  dismissToast: (key) =>
    set({ toasts: get().toasts.filter((t) => t.key !== key) }),

  // Back to auto clears the pill: the camera is following again.
  setCameraMode: (cameraMode) =>
    set(cameraMode === "auto" ? { cameraMode, recenterHint: false } : { cameraMode }),

  setFocusUserIds: (focusUserIds) => set(focusUserIds.length > 0 ? { focusUserIds, rideWith: null } : { focusUserIds }),

  setLens: (lens) => set({ lens }),

  markUserPan: () => set({ cameraMode: "manual", lastPanAtMs: Date.now() }),

  pickLens: (lens) => {
    const panned = get().cameraMode === "manual" && Date.now() - get().lastPanAtMs < PAN_HOLD_MS;
    set(
      panned
        ? { lens, focusUserIds: [], recenterHint: true }
        : { lens, focusUserIds: [], cameraMode: "auto", recenterHint: false },
    );
  },

  setRecenterHint: (recenterHint) => set({ recenterHint }),

  setMemberActionsFor: (memberActionsFor) => set({ memberActionsFor }),

  toggleFocusUserId: (userId) =>
    set((state) => ({
      rideWith: null,
      focusUserIds: state.focusUserIds.includes(userId)
        ? state.focusUserIds.filter((id) => id !== userId)
        : [...state.focusUserIds, userId],
    })),

  setDestDraft: (destDraft) => set({ destDraft }),
  setCreatePick: (createPick) => set({ createPick }),
  setFreshRoom: (freshRoom) => set({ freshRoom }),

  setRideWith: (rideWith) =>
    set(
      rideWith
        ? { rideWith, nav: null, cameraMode: "auto", focusUserIds: [], recenterHint: false }
        : { rideWith: null, cameraMode: "auto" },
    ),

  // Starting takes the camera back (auto) and clears focus: guidance owns
  // the view until you pan or end it.
  setNav: (nav) =>
    set(nav ? { nav, rideWith: null, cameraMode: "auto", focusUserIds: [], recenterHint: false } : { nav: null, cameraMode: "auto" }),

  requestConfirm: (req) =>
    new Promise<boolean>((resolve) => {
      // Never leave a previous caller hanging.
      confirmResolve?.(false);
      confirmResolve = resolve;
      set({ confirm: req });
    }),

  resolveConfirm: (confirmed) => {
    set({ confirm: null });
    confirmResolve?.(confirmed);
    confirmResolve = null;
  },

  reset: () => {
    const keep = get().confirm?.keepOnReset ? get().confirm : null;
    if (!keep) {
      confirmResolve?.(false);
      confirmResolve = null;
    }
    set({
      toasts: [],
      cameraMode: "auto",
      focusUserIds: [],
      lens: null,
      lastPanAtMs: 0,
      recenterHint: false,
      memberActionsFor: null,
      confirm: keep,
      destDraft: null,
      nav: null,
      rideWith: null,
    });
  },
}));

/** A one-button notice in the themed sheet, in place of Alert.alert. */
export function showNotice(title: string, body?: string, options: { keepOnReset?: boolean } = {}): Promise<boolean> {
  return useUiStore.getState().requestConfirm({
    title,
    body,
    confirmLabel: "OK",
    cancelLabel: null,
    destructive: false,
    keepOnReset: options.keepOnReset,
  });
}
