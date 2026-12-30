import AsyncStorage from "@react-native-async-storage/async-storage";

import { roomsRpc } from "@/services/rpc/rooms";
import { sendEvt } from "@/services/realtime/roomChannel";
import { useSessionStore } from "@/stores/sessionStore";
import { centerSquare, syncMyFace } from "../myFace";

jest.mock("expo-image-manipulator", () => ({ ImageManipulator: {}, SaveFormat: {} }));
jest.mock("expo-image-picker", () => ({}));
jest.mock("@/services/rpc/rooms", () => ({ roomsRpc: { saveFace: jest.fn() } }));
jest.mock("@/services/realtime/roomChannel", () => ({ sendEvt: jest.fn() }));
const saveFace = roomsRpc.saveFace as jest.Mock;

beforeEach(async () => {
  await AsyncStorage.clear();
  saveFace.mockReset().mockResolvedValue({ ok: true });
  useSessionStore.setState({ userId: "me", avatar: null, photo: null });
});

it("says nothing until a face is picked, then sends each choice once", async () => {
  await syncMyFace();
  expect(saveFace).not.toHaveBeenCalled();

  useSessionStore.getState().setPhoto("data:image/jpeg;base64,/9j/abc");
  await syncMyFace();
  await syncMyFace();
  expect(saveFace).toHaveBeenCalledTimes(1);
  expect(saveFace).toHaveBeenCalledWith("photo", "/9j/abc");
  expect(sendEvt).toHaveBeenCalledTimes(1);

  // Picking a drawn face takes the photo away here and there.
  useSessionStore.getState().setAvatar(2);
  await syncMyFace();
  expect(saveFace).toHaveBeenLastCalledWith("2", undefined);
  expect(useSessionStore.getState().photo).toBeNull();

  useSessionStore.getState().setAvatar(null);
  await syncMyFace();
  expect(saveFace).toHaveBeenLastCalledWith("auto", undefined);
});

it("tries again after no signal, and for a new identity", async () => {
  useSessionStore.getState().setAvatar("initial");
  saveFace.mockResolvedValueOnce({ ok: false, error: "network" });
  await syncMyFace();
  await syncMyFace();
  expect(saveFace).toHaveBeenCalledTimes(2);
  useSessionStore.setState({ userId: "someone-new" });
  await syncMyFace();
  expect(saveFace).toHaveBeenCalledTimes(3);
});

it("a choice made while sending goes out too", async () => {
  let done: (v: unknown) => void = () => {};
  useSessionStore.getState().setAvatar(1);
  saveFace.mockReturnValueOnce(new Promise((r) => (done = r)));
  const first = syncMyFace();
  await new Promise((r) => setTimeout(r, 5));
  useSessionStore.getState().setAvatar(4);
  void syncMyFace();
  done({ ok: true });
  await first;
  expect(saveFace).toHaveBeenLastCalledWith("4", undefined);
});

it("cuts the middle square", () => {
  expect(centerSquare(400, 300)).toEqual({ originX: 50, originY: 0, width: 300, height: 300 });
});
