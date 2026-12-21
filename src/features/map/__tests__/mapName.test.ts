import { mapName } from "@/features/map/MemberMarkers";

test("short names stay whole on the map", () => {
  expect(mapName("Rohan")).toBe("Rohan");
  expect(mapName("Jo Ann Lee")).toBe("Jo Ann Lee");
});

test("long names go by their first word", () => {
  expect(mapName("Christopher Montgomery")).toBe("Christopher");
  expect(mapName("Đặng Thị Ngọc Hân")).toBe("Đặng");
});

test("one long word is left for the pill to shorten", () => {
  expect(mapName("Benachrichtigung")).toBe("Benachrichtigung");
});
