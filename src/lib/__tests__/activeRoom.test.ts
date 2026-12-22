import AsyncStorage from "@react-native-async-storage/async-storage";

import { MAX_RECENTS, RECENTS_KEY, getRecentRooms, pushRecentRoom, recordRoomChange } from "@/lib/activeRoom";
import type { RoomRow } from "@/types/contracts";

describe("pushRecentRoom", () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  it("keeps what earlier visits learned when a rejoin passes the bare ref", async () => {
    await AsyncStorage.setItem(
      RECENTS_KEY,
      JSON.stringify([
        {
          id: "r1",
          code: "ABC123",
          name: "Old name",
          role: "spectator",
          mode: "leader",
          destLabel: "Lonavala",
          buds: [{ userId: "u2", name: "Asha" }],
          lastAtMs: 1,
        },
      ]),
    );
    await pushRecentRoom({ id: "r1", code: "ABC123", name: "New name", role: "traveler" });
    const [r] = await getRecentRooms();
    expect(r).toMatchObject({
      name: "New name",
      role: "traveler",
      mode: "leader",
      destLabel: "Lonavala",
      buds: [{ userId: "u2", name: "Asha" }],
    });
    expect(r.lastAtMs).toBeGreaterThan(1);
  });

  it("drops only the oldest trip once the history is full", async () => {
    const old = Array.from({ length: MAX_RECENTS }, (_, i) => ({ id: `o${i}`, code: `C${i}`, name: "", role: "traveler" }));
    await AsyncStorage.setItem(RECENTS_KEY, JSON.stringify(old));
    await pushRecentRoom({ id: "new", code: "NEW", name: "New", role: "traveler" });
    const ids = (await getRecentRooms()).map((r) => r.id);
    expect(ids).toHaveLength(MAX_RECENTS);
    expect(ids[0]).toBe("new");
    expect(ids).not.toContain(`o${MAX_RECENTS - 1}`);
  });

  it("follows the host's mid-trip changes, but not a room that ended", async () => {
    await pushRecentRoom({ id: "r1", code: "ABC", name: "Trip", role: "traveler" });
    const room = { id: "r1", name: "Trip", mode: "leader", status: "active", settings: { emoji: "🚗" } } as unknown as RoomRow;
    expect(await recordRoomChange(room)).toBe(true);
    expect((await getRecentRooms())[0]).toMatchObject({ mode: "leader", emoji: "🚗", role: "traveler" });
    // Same again: nothing to write.
    expect(await recordRoomChange(room)).toBe(false);
    expect(await recordRoomChange({ ...room, name: "Late", status: "ended" })).toBe(false);
    // Back to the default icon.
    expect(await recordRoomChange({ ...room, settings: { emoji: null } })).toBe(true);
    expect((await getRecentRooms())[0].emoji).toBeUndefined();
  });

  it("stamps a first visit so the Trips row has a date", async () => {
    await pushRecentRoom({ id: "r2", code: "XYZ789", name: "Trip", role: "traveler" });
    const [r] = await getRecentRooms();
    expect(typeof r.lastAtMs).toBe("number");
  });
});
