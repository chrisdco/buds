import AsyncStorage from "@react-native-async-storage/async-storage";

import { RECENTS_KEY, getRecentRooms, pushRecentRoom } from "@/lib/activeRoom";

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

  it("stamps a first visit so the Trips row has a date", async () => {
    await pushRecentRoom({ id: "r2", code: "XYZ789", name: "Trip", role: "traveler" });
    const [r] = await getRecentRooms();
    expect(typeof r.lastAtMs).toBe("number");
  });
});
