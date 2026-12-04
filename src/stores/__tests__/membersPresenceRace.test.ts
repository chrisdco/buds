import { useMembersStore } from "@/stores/membersStore";
import type { MemberRow } from "@/types/contracts";

const row = (userId: string): MemberRow => ({
  id: `m-${userId}`,
  room_id: "r",
  user_id: userId,
  display_name: userId,
  role: "traveler",
  sharing: true,
  arrived_at: null,
  last_lat: null,
  last_lng: null,
  last_heading: null,
  last_speed: null,
  last_seen_at: null,
  joined_at: "2026-01-01T00:00:00Z",
  left_at: null,
  kicked: false,
});

// The channel's presence sync can land before the member snapshot (or a
// late member_change row). Those members must not start out "offline".
describe("presence that arrives before member rows", () => {
  beforeEach(() => useMembersStore.getState().reset());

  it("a snapshot after a sync takes the synced presence", () => {
    useMembersStore.getState().syncPresence({ a: [{ appState: "active" }] } as never);
    useMembersStore.getState().applySnapshot([row("a"), row("b")]);
    const { a, b } = useMembersStore.getState().members;
    expect(a.online).toBe(true);
    expect(a.appState).toBe("active");
    expect(b.online).toBe(false);
  });

  it("a member row after a sync takes the synced presence", () => {
    useMembersStore.getState().syncPresence({ c: [{ appState: "bg" }] } as never);
    useMembersStore.getState().applyMemberRow(row("c"));
    const { c } = useMembersStore.getState().members;
    expect(c.online).toBe(true);
    expect(c.appState).toBe("bg");
  });

  it("reset forgets the old room's presence", () => {
    useMembersStore.getState().syncPresence({ a: [{}] } as never);
    useMembersStore.getState().reset();
    useMembersStore.getState().applySnapshot([row("a")]);
    expect(useMembersStore.getState().members.a.online).toBe(false);
  });
});
