import { homeMessage, roomExitMessage } from "@/lib/roomExit";
import { clockTime } from "@/lib/time";

const HOME = Date.parse("2026-12-08T20:00:00Z");
const tillHome = { host_id: "h", settings: { stop_on_arrival: true } };

describe("roomExitMessage", () => {
  it("says home safe, and when, only once the server marked them home", () => {
    expect(roomExitMessage("ended", tillHome, "u2", "Asha", HOME)).toEqual({
      title: "Home safe",
      body: `Asha got home at ${clockTime(HOME)}, so sharing stopped.`,
    });
    expect(roomExitMessage("ended", tillHome, "h", "Asha", HOME).title).toBe("You're home");
    expect(homeMessage(HOME)).toBe(`I got home at ${clockTime(HOME)}.`);
  });

  it("never says home when they ended it by hand or time ran out", () => {
    const msg = roomExitMessage("ended", tillHome, "u2", "Asha", null);
    expect(msg.title).toBe("Sharing stopped");
    expect(msg.body).toContain("Check with them");
    expect(roomExitMessage("ended", tillHome, "h", "Asha", null).title).toBe("Trip over");
  });

  it("other rooms and reasons keep the plain messages", () => {
    const plain = { host_id: "h", settings: {} };
    expect(roomExitMessage("ended", plain, "u2", "Asha", HOME).body).toBe("This trip has ended.");
    expect(roomExitMessage("kicked", tillHome, "u2", "Asha", null).body).toBe("The host removed you from this trip.");
  });
});
