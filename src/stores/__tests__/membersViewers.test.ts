import { useMembersStore } from "@/stores/membersStore";
import type { MemberRow } from "@/types/contracts";

function row(userId: string, overrides: Partial<MemberRow> = {}): MemberRow {
  return {
    id: `m-${userId}`,
    room_id: "room-1",
    user_id: userId,
    display_name: userId,
    role: "traveler",
    sharing: true,
    arrived_at: null,
    last_lat: 19.07,
    last_lng: 72.87,
    last_heading: null,
    last_speed: null,
    last_seen_at: new Date().toISOString(),
    joined_at: new Date().toISOString(),
    left_at: null,
    kicked: false,
    sos_at: null,
    ...overrides,
  };
}

beforeEach(() => useMembersStore.getState().reset());

describe("browser viewers", () => {
  it("keeps viewers out of members, from a snapshot", () => {
    useMembersStore.getState().applySnapshot([row("asha"), row("dad", { role: "viewer", display_name: "Dad" })]);
    const s = useMembersStore.getState();
    expect(Object.keys(s.members)).toEqual(["asha"]);
    expect(s.viewers.dad).toEqual({ userId: "dad", memberId: "m-dad", name: "Dad" });
  });

  it("adds and drops viewers from member rows", () => {
    const store = useMembersStore.getState();
    store.applyMemberRow(row("dad", { role: "viewer" }));
    expect(useMembersStore.getState().viewers.dad).toBeDefined();
    expect(useMembersStore.getState().members.dad).toBeUndefined();

    store.applyMemberRow(row("dad", { role: "viewer", left_at: new Date().toISOString() }));
    expect(useMembersStore.getState().viewers.dad).toBeUndefined();

    store.applyMemberRow(row("mum", { role: "viewer" }));
    store.applyMemberRow(row("mum", { role: "viewer", kicked: true }));
    expect(useMembersStore.getState().viewers).toEqual({});
  });

  it("ignores ticks from a viewer id", () => {
    useMembersStore.getState().applyMemberRow(row("dad", { role: "viewer" }));
    useMembersStore.getState().applyTick({ u: "dad", t: Date.now(), la: 1, ln: 2, st: "mv" });
    expect(useMembersStore.getState().members.dad).toBeUndefined();
  });

  it("moves someone who rejoins as a traveler back into members", () => {
    useMembersStore.getState().applyMemberRow(row("dad", { role: "viewer" }));
    useMembersStore.getState().applyMemberRow(row("dad"));
    expect(useMembersStore.getState().viewers.dad).toBeUndefined();
    expect(useMembersStore.getState().members.dad?.role).toBe("traveler");
  });
});
