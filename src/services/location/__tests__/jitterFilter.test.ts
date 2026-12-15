import { createJitterFilter, type Fix } from "@/services/location/jitterFilter";

function fix(partial: Partial<Fix>): Fix {
  return { lat: 48.2, lng: 16.37, accuracy: 10, atMs: 0, ...partial };
}

describe("createJitterFilter", () => {
  it("accepts a normal sequence", () => {
    const filter = createJitterFilter();
    expect(filter(fix({ atMs: 0 }))).not.toBeNull();
    expect(filter(fix({ lat: 48.2001, atMs: 2000 }))).not.toBeNull();
  });

  it("rejects fixes with poor accuracy", () => {
    const filter = createJitterFilter();
    expect(filter(fix({ accuracy: 150 }))).toBeNull();
  });

  it("rejects GPS teleports (implied speed > 70 m/s)", () => {
    const filter = createJitterFilter();
    filter(fix({ atMs: 0 }));
    // ~1.1km in one second
    expect(filter(fix({ lat: 48.21, atMs: 1000 }))).toBeNull();
  });

  it("re-anchors after several agreeing teleports in a row", () => {
    const filter = createJitterFilter();
    filter(fix({ atMs: 0 }));
    // 19 km away: the first two are rejected, the third agreeing one wins.
    expect(filter(fix({ lat: 48.03, atMs: 1000 }))).toBeNull();
    expect(filter(fix({ lat: 48.0301, atMs: 2000 }))).toBeNull();
    expect(filter(fix({ lat: 48.0302, atMs: 3000 }))).not.toBeNull();
    // Normal movement from the new anchor is accepted.
    expect(filter(fix({ lat: 48.0303, atMs: 4000 }))).not.toBeNull();
  });

  it("does not re-anchor on scattered teleports", () => {
    const filter = createJitterFilter();
    filter(fix({ atMs: 0 }));
    expect(filter(fix({ lat: 48.03, atMs: 1000 }))).toBeNull();
    expect(filter(fix({ lat: 48.4, atMs: 2000 }))).toBeNull();
    expect(filter(fix({ lat: 48.03, atMs: 3000 }))).toBeNull();
    // A good fix near the original anchor still passes and clears the run.
    expect(filter(fix({ lat: 48.2001, atMs: 4000 }))).not.toBeNull();
  });

  it("rejects out-of-order timestamps", () => {
    const filter = createJitterFilter();
    filter(fix({ atMs: 5000 }));
    expect(filter(fix({ atMs: 4000 }))).toBeNull();
  });
});
