import { create } from "zustand";

import { roomsRpc } from "@/services/rpc/rooms";
import type { BudRef, RoomInvite, RpcError } from "@/types/contracts";

// Add as bud, and invites from buds (docs/product-plan.md, stage 2). The
// server keeps the list (so a bud can be invited from any screen); this is
// the in-memory copy, refreshed on focus.

interface BudsState {
  /** null = not loaded yet. */
  buds: BudRef[] | null;
  invites: RoomInvite[];
  refreshBuds: () => Promise<void>;
  refreshInvites: () => Promise<void>;
  add: (userId: string) => Promise<RpcError | null>;
  remove: (userId: string) => Promise<void>;
  invite: (roomId: string, userId: string) => Promise<RpcError | null>;
  dismiss: (inviteId: string) => Promise<void>;
  reset: () => void;
}

export const useBudsStore = create<BudsState>()((set, get) => ({
  buds: null,
  invites: [],

  refreshBuds: async () => {
    const r = await roomsRpc.listBuds();
    if (r.ok) set({ buds: r.buds });
  },

  refreshInvites: async () => {
    const r = await roomsRpc.myInvites();
    if (r.ok) set({ invites: r.invites });
  },

  add: async (userId) => {
    const r = await roomsRpc.addBud(userId);
    if (!r.ok) return r.error;
    set({ buds: [r.bud, ...(get().buds ?? []).filter((b) => b.user_id !== userId)] });
    return null;
  },

  remove: async (userId) => {
    set({ buds: (get().buds ?? []).filter((b) => b.user_id !== userId) });
    await roomsRpc.removeBud(userId);
  },

  invite: async (roomId, userId) => {
    const r = await roomsRpc.inviteBud(roomId, userId);
    return r.ok ? null : r.error;
  },

  dismiss: async (inviteId) => {
    set({ invites: get().invites.filter((i) => i.id !== inviteId) });
    await roomsRpc.dismissInvite(inviteId);
  },

  reset: () => set({ buds: null, invites: [] }),
}));

export function isBud(buds: BudRef[] | null, userId: string): boolean {
  return buds?.some((b) => b.user_id === userId) ?? false;
}

/** Words for an invite failure. */
export function inviteErrorText(error: RpcError): string {
  switch (error) {
    case "already_member":
      return "They're already in this room.";
    case "rate_limited":
      return "That's a lot of invites. Try again in a bit.";
    case "not_member":
    case "room_ended":
      return "This room isn't open any more.";
    case "not_bud":
      return "Add them as a bud first.";
    default:
      return "Couldn't send the invite. Check your connection.";
  }
}
