import { useRoomStore } from "@/stores/roomStore";

describe("ending a room yourself", () => {
  it("remembers which room this device ended until reset", () => {
    useRoomStore.getState().setEnding("r1");
    expect(useRoomStore.getState().endingRoomId).toBe("r1");
    useRoomStore.getState().reset();
    expect(useRoomStore.getState().endingRoomId).toBeNull();
  });
});
