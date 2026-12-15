import { roomsRpc } from "@/services/rpc/rooms";
import { inviteErrorText, isBud, useBudsStore } from "@/stores/budsStore";

jest.mock("@/services/rpc/rooms", () => ({
  roomsRpc: {
    listBuds: jest.fn(async () => ({ ok: true, buds: [{ user_id: "a", name: "Asha" }] })),
    addBud: jest.fn(async (id: string) => ({ ok: true, bud: { user_id: id, name: "Ravi" } })),
    removeBud: jest.fn(async () => ({ ok: true })),
    inviteBud: jest.fn(async () => ({ ok: false, error: "rate_limited" })),
    myInvites: jest.fn(async () => ({
      ok: true,
      invites: [{ id: "i1", from_id: "a", from_name: "Asha", room_id: "r", room_name: "Dinner", code: "ABC234", mode: "converge", created_at: "" }],
    })),
    dismissInvite: jest.fn(async () => ({ ok: true })),
  },
}));

beforeEach(() => {
  jest.clearAllMocks();
  useBudsStore.getState().reset();
});

describe("buds store", () => {
  it("loads, adds and removes buds", async () => {
    const s = useBudsStore.getState();
    await s.refreshBuds();
    expect(isBud(useBudsStore.getState().buds, "a")).toBe(true);
    expect(await s.add("b")).toBeNull();
    expect(useBudsStore.getState().buds?.map((b) => b.user_id)).toEqual(["b", "a"]);
    await s.remove("a");
    expect(roomsRpc.removeBud).toHaveBeenCalledWith("a");
    expect(isBud(useBudsStore.getState().buds, "a")).toBe(false);
  });

  it("surfaces add failures and leaves the list alone", async () => {
    (roomsRpc.addBud as jest.Mock).mockResolvedValueOnce({ ok: false, error: "no_shared_room" });
    expect(await useBudsStore.getState().add("x")).toBe("no_shared_room");
    expect(useBudsStore.getState().buds).toBeNull();
  });

  it("loads and dismisses invites", async () => {
    await useBudsStore.getState().refreshInvites();
    expect(useBudsStore.getState().invites).toHaveLength(1);
    await useBudsStore.getState().dismiss("i1");
    expect(useBudsStore.getState().invites).toHaveLength(0);
    expect(roomsRpc.dismissInvite).toHaveBeenCalledWith("i1");
  });

  it("returns invite errors in words", async () => {
    const err = await useBudsStore.getState().invite("r", "a");
    expect(err).toBe("rate_limited");
    expect(inviteErrorText(err!)).toMatch(/lot of invites/);
    expect(inviteErrorText("already_member")).toMatch(/already in this room/);
  });
});
