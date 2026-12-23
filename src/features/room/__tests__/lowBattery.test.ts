import { batteryStep, NEW_SPELL } from "@/features/room/lowBattery";

jest.mock("expo-battery", () => ({}));
jest.mock("@/services/rpc/rooms", () => ({ roomsRpc: {} }));

const base = { level: 0.12, charging: false, auto: true, onScreen: true, myStatus: null, spell: NEW_SPELL };

describe("batteryStep", () => {
  it("shares once per low spell when it's on", () => {
    expect(batteryStep(base)).toBe("send");
    expect(batteryStep({ ...base, spell: { sent: true, asked: false } })).toBeNull();
  });

  it("asks once, on screen only, when it's off", () => {
    const off = { ...base, auto: false };
    expect(batteryStep(off)).toBe("ask");
    expect(batteryStep({ ...off, onScreen: false })).toBeNull();
    expect(batteryStep({ ...off, spell: { sent: false, asked: true } })).toBeNull();
  });

  it("never replaces a status you set", () => {
    expect(batteryStep({ ...base, myStatus: "fuel" })).toBeNull();
  });

  it("takes down its own status on a charger, and nobody else's", () => {
    const sent = { sent: true, asked: false };
    expect(batteryStep({ ...base, charging: true, myStatus: "battery", spell: sent })).toBe("clear");
    expect(batteryStep({ ...base, charging: true, myStatus: "battery" })).toBeNull();
    expect(batteryStep({ ...base, charging: true, myStatus: "fuel", spell: sent })).toBe("rearm");
  });

  it("does nothing between low and fine, or without a reading", () => {
    expect(batteryStep({ ...base, level: 0.18 })).toBeNull();
    expect(batteryStep({ ...base, level: 0.18, spell: { sent: true, asked: false }, myStatus: "battery" })).toBeNull();
    expect(batteryStep({ ...base, level: -1 })).toBeNull();
  });
});
