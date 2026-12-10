import { EXPERIMENTS, assignedArm, resolveArm } from "@/lib/variants";

describe("layout variants", () => {
  it("gives the fallback when not A/B or signed out", () => {
    expect(assignedArm("carsMap", "u1")).toBe(EXPERIMENTS.carsMap.fallback);
    expect(assignedArm("carsSheet", null)).toBe(EXPERIMENTS.carsSheet.fallback);
  });

  it("assigns A/B arms stably and roughly half each way", () => {
    const ids = Array.from({ length: 400 }, (_, i) => `user-${i}`);
    const arms = ids.map((id) => assignedArm("carsSheet", id));
    expect(ids.map((id) => assignedArm("carsSheet", id))).toEqual(arms);
    const grouped = arms.filter((a) => a === "grouped").length;
    expect(grouped).toBeGreaterThan(150);
    expect(grouped).toBeLessThan(250);
  });

  it("lets a choice win, and ignores a stale one", () => {
    expect(resolveArm("carsMap", "u1", { carsMap: "everyone" })).toBe("everyone");
    expect(resolveArm("carsMap", "u1", { carsMap: "retired-arm" })).toBe("perCar");
  });
});
