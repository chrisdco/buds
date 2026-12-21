import { redirectSystemPath } from "@/app/+native-intent";
import { isMapsUrl, nameFromMapsUrl, parseSharedText, pinFromMapsUrl } from "@/lib/sharedPlace";
import { resolveSharedPlace } from "@/services/places/shared";

const FULL =
  "https://www.google.com/maps/place/Bastian+Bandra/@19.0701,72.8301,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x1!8m2!3d19.0596!4d72.8295!16s";
const realFetch = global.fetch;
const fetchMock = jest.fn();
beforeEach(() => {
  fetchMock.mockReset();
  global.fetch = fetchMock as never;
});
afterAll(() => {
  global.fetch = realFetch;
});

test("reads the name and link Google Maps shares", () => {
  expect(parseSharedText("Bastian Bandra\n022 2642 0145\n\nhttps://maps.app.goo.gl/abc123")).toEqual({
    name: "Bastian Bandra",
    url: "https://maps.app.goo.gl/abc123",
  });
});

test("only Google's own maps links count", () => {
  for (const ok of ["https://maps.app.goo.gl/x", "https://goo.gl/maps/x", "https://maps.google.co.in/?q=1", FULL]) {
    expect(isMapsUrl(ok)).toBe(true);
  }
  for (const bad of [
    "http://maps.app.goo.gl/x",
    "https://maps.app.goo.gl.evil.com/x",
    "https://google.com.evil.com/maps",
    "https://goo.gl/abc",
    "https://www.google.com/search?q=x",
    "nonsense",
  ]) {
    expect(isMapsUrl(bad)).toBe(false);
  }
});

test("the place's pin wins over where the map was looking", () => {
  expect(pinFromMapsUrl(FULL)).toEqual({ lat: 19.0596, lng: 72.8295 });
  expect(pinFromMapsUrl("https://www.google.com/maps/@19.07,72.83,17z")).toBeNull();
  expect(pinFromMapsUrl("https://maps.google.com/?q=18.922,72.8347")).toEqual({ lat: 18.922, lng: 72.8347 });
  expect(pinFromMapsUrl("https://maps.google.com/?q=918.9,72.8")).toBeNull();
  expect(nameFromMapsUrl(FULL)).toBe("Bastian Bandra");
});

test("follows the short link to the exact pin", async () => {
  fetchMock.mockResolvedValue({ url: FULL });
  await expect(resolveSharedPlace("Bastian\nhttps://maps.app.goo.gl/abc")).resolves.toEqual({
    kind: "pin",
    lat: 19.0596,
    lng: 72.8295,
    name: "Bastian",
  });
});

test("goes through Google's consent page", async () => {
  fetchMock.mockResolvedValue({ url: `https://consent.google.com/m?continue=${encodeURIComponent(FULL)}` });
  await expect(resolveSharedPlace("https://maps.app.goo.gl/abc")).resolves.toMatchObject({ kind: "pin", name: "Bastian Bandra" });
});

test("searches the name when the link has no pin, fails, or leads elsewhere", async () => {
  const search = { kind: "search", query: "Bastian" };
  fetchMock.mockResolvedValueOnce({ url: "https://maps.google.com/?q=Bastian,+Bandra&ftid=0x1" });
  await expect(resolveSharedPlace("Bastian\nhttps://maps.app.goo.gl/abc")).resolves.toEqual(search);
  fetchMock.mockRejectedValueOnce(new Error("offline"));
  await expect(resolveSharedPlace("Bastian\nhttps://maps.app.goo.gl/abc")).resolves.toEqual(search);
  fetchMock.mockResolvedValueOnce({ url: "https://evil.example/!3d1!4d1" });
  await expect(resolveSharedPlace("Bastian\nhttps://maps.app.goo.gl/abc")).resolves.toEqual(search);
});

test("never fetches a link that isn't Google Maps", async () => {
  await expect(resolveSharedPlace("https://evil.example/x")).resolves.toBeNull();
  await expect(resolveSharedPlace("")).resolves.toBeNull();
  expect(fetchMock).not.toHaveBeenCalled();
});

test("shares go to the share screen, invites don't", () => {
  const go = (path: string) => redirectSystemPath({ path, initial: true });
  expect(go("buds://expo-sharing")).toBe("/share");
  expect(go("buds://join/ABC234")).toBe("buds://join/ABC234");
  expect(go("https://buds-join.vercel.app/join/ABC234")).toBe("https://buds-join.vercel.app/join/ABC234");
});
