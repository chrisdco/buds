import { parseCreateParams, placeCreateParams } from "@/lib/tripPresets";

it("a picked place leaves the kind of trip open", () => {
  const params = placeCreateParams({ lat: 19.1, lng: 72.8, name: "Juhu Beach" });
  expect(params).toEqual({ destLat: "19.1", destLng: "72.8", destLabel: "Juhu Beach" });
});

describe("parseCreateParams", () => {
  it("accepts a full valid set", () => {
    expect(
      parseCreateParams({ mode: "leader", limit: "6", duration: "4", name: "Night ride" }),
    ).toEqual({ mode: "leader", limit: 6, durationHours: 4, name: "Night ride" });
  });

  it("falls back field-by-field on garbage", () => {
    expect(
      parseCreateParams({ mode: "rocket", limit: "99", duration: "forever", name: "  " }),
    ).toEqual({ mode: "converge", limit: 10, durationHours: 12, name: undefined });
  });

  it("maps none to no-limit and caps names at 60", () => {
    expect(parseCreateParams({ duration: "none", name: "x".repeat(100) }).durationHours).toBeNull();
    expect(parseCreateParams({ name: "x".repeat(100) }).name).toHaveLength(60);
  });

  it("accepts a valid destination pick and caps its label", () => {
    expect(
      parseCreateParams({ destLat: "12.97", destLng: "77.59", destLabel: "MG Road" }).dest,
    ).toEqual({ lat: 12.97, lng: 77.59, label: "MG Road" });
    expect(
      parseCreateParams({ destLat: "12.97", destLng: "77.59", destLabel: "x".repeat(100) }).dest
        ?.label,
    ).toHaveLength(80);
  });

  it("drops partial or garbage destinations", () => {
    expect(parseCreateParams({ destLat: "12.97" }).dest).toBeUndefined();
    expect(
      parseCreateParams({ destLat: "nowhere", destLng: "77.59", destLabel: "X" }).dest,
    ).toBeUndefined();
    expect(parseCreateParams({}).dest).toBeUndefined();
  });
});

describe("parseCreateParams destination", () => {
  it("keeps real coordinates", () => {
    expect(parseCreateParams({ destLat: "12.93244", destLng: "77.62326", destLabel: "Topgrep" }).dest).toEqual({
      lat: 12.93244,
      lng: 77.62326,
      label: "Topgrep",
    });
  });

  it("treats missing or empty coordinates as no destination, not 0,0", () => {
    expect(parseCreateParams({ destLabel: "Topgrep" }).dest).toBeUndefined();
    expect(parseCreateParams({ destLat: "", destLng: " ", destLabel: "Topgrep" }).dest).toBeUndefined();
  });
});
