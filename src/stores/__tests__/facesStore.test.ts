import AsyncStorage from "@react-native-async-storage/async-storage";

import { roomsRpc } from "@/services/rpc/rooms";
import { CHECK_EVERY_MS, readFace, useFacesStore } from "@/stores/facesStore";

jest.mock("@/services/rpc/rooms", () => ({ roomsRpc: { getFaces: jest.fn() } }));
const getFaces = roomsRpc.getFaces as jest.Mock;
const answer = (faces: unknown[]) => ({ ok: true, faces });
const settle = () => jest.advanceTimersByTimeAsync(100);

beforeEach(async () => {
  jest.useFakeTimers();
  useFacesStore.getState().reset();
  await AsyncStorage.clear();
  getFaces.mockReset().mockResolvedValue(answer([]));
});
afterEach(() => jest.useRealTimers());

it("asks once for faces that show up together, and keeps them on the phone", async () => {
  getFaces.mockResolvedValue(answer([{ id: "a", v: 7, face: "photo", photo: "/9j/xyz" }]));
  const { need } = useFacesStore.getState();
  need("a");
  need("b");
  need("a");
  await settle();
  expect(getFaces).toHaveBeenCalledTimes(1);
  expect(getFaces).toHaveBeenCalledWith({ a: 0, b: 0 });
  expect(useFacesStore.getState().faces.a).toEqual({ v: 7, face: "photo", photo: "data:image/jpeg;base64,/9j/xyz" });

  // Next start: shown from the phone, and only the version is sent.
  useFacesStore.getState().reset();
  getFaces.mockResolvedValue(answer([]));
  need("a");
  await settle();
  expect(getFaces).toHaveBeenLastCalledWith({ a: 7 });
  expect(useFacesStore.getState().faces.a.face).toBe("photo");
});

it("rechecks only when due, and drops a face that was taken back", async () => {
  getFaces.mockResolvedValueOnce(answer([{ id: "a", v: 7, face: "3", photo: null }]));
  useFacesStore.getState().need("a");
  await settle();
  expect(useFacesStore.getState().faces.a.face).toBe(3);
  useFacesStore.getState().recheck();
  await settle();
  expect(getFaces).toHaveBeenCalledTimes(1);

  await jest.advanceTimersByTimeAsync(CHECK_EVERY_MS);
  getFaces.mockResolvedValueOnce(answer([{ id: "a", v: 0, face: null, photo: null }]));
  useFacesStore.getState().recheck();
  await settle();
  expect(useFacesStore.getState().faces.a).toBeUndefined();
  expect(await AsyncStorage.getItem("buds.face.a")).toBeNull();
});

it("a change mid-trip is fetched at once, but a flood of them isn't", async () => {
  useFacesStore.getState().need("a");
  await settle();
  useFacesStore.getState().changed("a");
  await settle();
  expect(getFaces).toHaveBeenCalledTimes(2);
  for (let i = 0; i < 20; i++) useFacesStore.getState().changed("a");
  await settle();
  expect(getFaces).toHaveBeenCalledTimes(2);
  await jest.advanceTimersByTimeAsync(20_000);
  expect(getFaces).toHaveBeenCalledTimes(3);
});

it("an answer that lands after a wipe changes nothing", async () => {
  let give: (v: unknown) => void = () => {};
  getFaces.mockReturnValueOnce(new Promise((r) => (give = r)));
  useFacesStore.getState().need("a");
  await settle();
  useFacesStore.getState().reset();
  give(answer([{ id: "a", v: 7, face: "initial" }]));
  await settle();
  expect(useFacesStore.getState().faces).toEqual({});
});

it("ignores rows that aren't a face", () => {
  expect(readFace({ v: 1, face: "photo", photo: "http://x" })).toBeNull();
  expect(readFace({ v: 1, face: "evil" })).toBeNull();
  expect(readFace({ v: 0, face: "2" })).toBeNull();
});
