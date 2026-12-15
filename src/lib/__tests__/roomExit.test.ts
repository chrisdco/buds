import { roomExitMessage } from "@/lib/roomExit";

const NOW = Date.parse("2026-12-08T20:00:00Z");
const tillHome = { host_id: "h", settings: { stop_on_arrival: true }, expires_at: "2026-12-09T08:00:00Z" };

describe("roomExitMessage", () => {
  it("a till-home room that ends early means the host got home", () => {
    expect(roomExitMessage("ended", tillHome, "u2", "Asha", NOW)).toEqual({
      title: "Home safe",
      body: "Asha got home, so sharing stopped.",
    });
    expect(roomExitMessage("ended", tillHome, "h", "Asha", NOW).title).toBe("You're home");
  });

  it("past its safety expiry it's an ordinary close", () => {
    const late = Date.parse("2026-12-09T09:00:00Z");
    expect(roomExitMessage("ended", tillHome, "u2", "Asha", late)).toEqual({
      title: "Room closed",
      body: "This room has ended.",
    });
  });

  it("other rooms and reasons keep the plain messages", () => {
    const plain = { host_id: "h", settings: {}, expires_at: null };
    expect(roomExitMessage("ended", plain, "u2", "Asha", NOW).body).toBe("This room has ended.");
    expect(roomExitMessage("kicked", tillHome, "u2", "Asha", NOW).body).toBe("The host removed you from this room.");
  });
});
