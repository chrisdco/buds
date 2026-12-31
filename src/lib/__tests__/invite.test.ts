import { isWatchLink, parseInviteCode } from "@/lib/ids";
import { inviteHeadline, inviteMessage, inviteUrl, nudgeMessage, whatsappShareUrl } from "@/lib/invite";

describe("invite links", () => {
  it("say no app is needed when friends can join from a browser", () => {
    const text = inviteMessage({ mode: "converge", name: "x", code: "ABC234", settings: { web_join: true } }, "Juhu Beach");
    expect(text).toContain("it works in your browser");
    expect(parseInviteCode(text)).toBe("ABC234");
  });

  it("send a browser guest back to their page, and the app a code it can read", () => {
    const text = nudgeMessage("Sam Rao", "ABC234", true);
    expect(text).toContain("/trip/ABC234");
    expect(text).not.toContain("Open Buds");
    expect(parseInviteCode(text)).toBe("ABC234");
  });

  it("are https and parse back to the code", () => {
    const url = inviteUrl("ABC234");
    expect(url).toMatch(/^https:\/\/.+\/join\/ABC234$/);
    expect(parseInviteCode(url)).toBe("ABC234");
  });

  it("share live sends a link that only watches", () => {
    const text = inviteMessage({ mode: "solo", name: "x", code: "ABC234", settings: { web_view: true, web_join: false } }, null);
    expect(text).toContain("it works in your browser");
    expect(parseInviteCode(text)).toBe("ABC234");
    expect(isWatchLink(text)).toBe(true);
    expect(isWatchLink(inviteUrl("ABC234", "converge"))).toBe(false);
  });

  it("lead with the place when there is one", () => {
    expect(inviteHeadline("converge", "Asha's meetup", "Juhu Beach")).toBe("Meet me at Juhu Beach.");
    expect(inviteHeadline("converge", "Asha's meetup", null)).toBe("Join my meet-up “Asha's meetup”.");
    expect(inviteHeadline("leader", "Goa run", "Baga Beach")).toBe("Convoy to Baga Beach, follow me.");
    expect(inviteHeadline("solo", "x", null)).toBe("Here's where I am, live.");
    expect(inviteHeadline("solo", "x", "Home", true)).toBe("Here's where I am, live, until I get home.");
  });

  it("message carries the link and the code fallback", () => {
    const text = inviteMessage({ mode: "converge", name: "x", code: "ABC234" }, "Juhu Beach");
    expect(text.split("\n")).toEqual([
      "Meet me at Juhu Beach. See each other on the map on the way:",
      inviteUrl("ABC234"),
      "(or enter code ABC234 in Buds)",
    ]);
    // Whatever the room is called, the parser finds the link, not a code-shaped word.
    expect(parseInviteCode(text)).toBe("ABC234");
  });

  it("WhatsApp gets the text encoded", () => {
    expect(whatsappShareUrl("a b\nc")).toBe("https://wa.me/?text=a%20b%0Ac");
  });
});
