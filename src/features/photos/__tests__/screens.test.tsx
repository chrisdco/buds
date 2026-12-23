import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import * as ImagePicker from "expo-image-picker";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { captureRef } from "react-native-view-shot";

import AlbumScreen from "@/app/album/[id]";
import CardScreen from "@/app/card/[id]";
import type { Album } from "@/features/photos/album";
import * as io from "@/features/photos/io";
import { TripPhotos } from "@/features/photos/TripPhotos";
import { setAppConfigForTest } from "@/lib/appConfig";
import type { ActiveRoomRef } from "@/lib/activeRoom";
import { roomsRpc } from "@/services/rpc/rooms";
import { usePhotosStore } from "@/stores/photosStore";
import { useRecentsStore } from "@/stores/recentsStore";
import { useSessionStore } from "@/stores/sessionStore";
import { useUiStore } from "@/stores/uiStore";

const mockPush = jest.fn();
jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual<typeof import("react")>("react");
  return {
    useLocalSearchParams: () => ({ id: "r" }),
    useRouter: () => ({ push: mockPush, back: jest.fn(), replace: jest.fn(), canGoBack: () => true }),
    useFocusEffect: (fn: () => void) => useEffect(fn, [fn]),
  };
});
jest.mock("@/features/photos/io");
jest.mock("expo-image-picker", () => ({ launchImageLibraryAsync: jest.fn() }));
jest.mock("react-native-view-shot", () => ({ captureRef: jest.fn(), releaseCapture: jest.fn() }));
jest.mock("@/services/rpc/rooms", () => ({ roomsRpc: { tripAlbum: jest.fn(), addTripPhoto: jest.fn(), finishTripPhoto: jest.fn(), removeTripPhoto: jest.fn() } }));

const rpc = roomsRpc as unknown as Record<string, jest.Mock>;
const files = io as jest.Mocked<typeof io>;
const server = (photos: [string, string, string][], over = {}) => ({
  ok: true, until: null, open: true, host: false, mine_max: 20,
  photos: photos.map(([id, user_id, by]) => ({ id, user_id, by, w: 4, h: 3, at: "2026-12-20T10:00:00Z" })), ...over,
});
const inAWeek = () => new Date(Date.now() + 6 * 86_400_000).toISOString();

beforeEach(async () => {
  jest.clearAllMocks();
  await usePhotosStore.getState().wipe();
  await AsyncStorage.clear();
  setAppConfigForTest({ photos: { url: "https://x" } });
  useSessionStore.setState({ userId: "me", displayName: "Asha" });
  useRecentsStore.setState({ recents: [{ id: "r", code: "ABCDEF", name: "Alibaug weekend", role: "traveler", buds: [{ userId: "b", name: "Ben" }], startedAtMs: 1, endedAtMs: 7_200_001 } as ActiveRoomRef] });
  files.thumbUri.mockImplementation((_r, id) => `file:///${id}.jpg`);
  files.fetchFull.mockImplementation(async (_r, id) => `file:///full-${id}.jpg`);
  files.saveToGallery.mockResolvedValue(true);
});

it("shows who added what, and saves everyone else's once", async () => {
  rpc.tripAlbum.mockResolvedValue(server([["1", "me", "Asha"], ["2", "b", "Ben"], ["3", "b", "Ben"]], { until: inAWeek() }));
  await render(<AlbumScreen />);
  expect(await screen.findByText("3 photos from 2 buds")).toBeTruthy();
  expect(screen.getByText(/^Gone on /)).toBeTruthy();
  await act(async () => fireEvent.press(screen.getByTestId("album-save-all")));
  await waitFor(() => expect(files.saveToGallery).toHaveBeenCalledTimes(2));
  // Yours are already on this phone, and theirs are now too.
  await waitFor(() => expect(screen.queryByTestId("album-save-all")).toBeNull());
});

it("asks only for as many as you may still add", async () => {
  rpc.tripAlbum.mockResolvedValue(server(Array.from({ length: 18 }, (_, i) => [`${i}`, "me", "Asha"])));
  jest.mocked(ImagePicker.launchImageLibraryAsync).mockResolvedValue({ canceled: true, assets: null });
  await render(<AlbumScreen />);
  await screen.findByText("18 photos");
  await act(async () => fireEvent.press(screen.getByTestId("album-add")));
  expect(jest.mocked(ImagePicker.launchImageLibraryAsync).mock.calls[0][0]).toMatchObject({ selectionLimit: 2, exif: false });
});

it("says the album is empty, closed, or not yours", async () => {
  rpc.tripAlbum.mockResolvedValue(server([]));
  const a = await render(<AlbumScreen />);
  expect(await screen.findByText("No photos yet")).toBeTruthy();
  await a.unmount();
  rpc.tripAlbum.mockResolvedValue(server([], { open: false, until: "2020-01-01T00:00:00Z" }));
  const b = await render(<AlbumScreen />);
  expect(await screen.findByText("This album has closed")).toBeTruthy();
  expect(screen.queryByTestId("album-add")).toBeNull();
  await b.unmount();
  await usePhotosStore.getState().wipe();
  await AsyncStorage.clear();
  rpc.tripAlbum.mockResolvedValue({ ok: false, error: "not_member" });
  await render(<AlbumScreen />);
  expect(await screen.findByText("Only for people on the trip")).toBeTruthy();
});

it("opens a photo, and takes yours back only after asking", async () => {
  rpc.tripAlbum.mockResolvedValue(server([["1", "me", "Asha"], ["2", "b", "Ben"]]));
  rpc.removeTripPhoto.mockResolvedValue({ ok: true });
  await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 40, bottom: 20, left: 0, right: 0 } }}>
      <GestureHandlerRootView>
        <AlbumScreen />
      </GestureHandlerRootView>
    </SafeAreaProvider>,
  );
  await act(async () => fireEvent.press(await screen.findByTestId("photo-0")));
  expect(await screen.findByText("1 of 2")).toBeTruthy();
  expect(screen.queryByTestId("viewer-report")).toBeNull();
  await act(async () => fireEvent.press(screen.getByTestId("viewer-remove")));
  expect(rpc.removeTripPhoto).not.toHaveBeenCalled();
  await act(async () => useUiStore.getState().resolveConfirm(true));
  await waitFor(() => expect(usePhotosStore.getState().albums.r.photos.map((p) => p.id)).toEqual(["2"]));
});

describe("on the trip's page", () => {
  it("offers photos while the album is open", async () => {
    rpc.tripAlbum.mockResolvedValue(server([], { until: inAWeek() }));
    await render(<TripPhotos roomId="r" endedAtMs={Date.now()} />);
    await act(async () => fireEvent.press(await screen.findByTestId("trip-add-photos")));
    expect(mockPush).toHaveBeenCalledWith({ pathname: "/album/[id]", params: { id: "r" } });
  });
  it("shows the first three and how many more", async () => {
    rpc.tripAlbum.mockResolvedValue(server(["1", "2", "3", "4", "5"].map((id) => [id, "b", "Ben"])));
    await render(<TripPhotos roomId="r" endedAtMs={Date.now()} />);
    expect(await screen.findByText("+2")).toBeTruthy();
  });
  it("stays away when photos are off, and from an old trip without any", async () => {
    setAppConfigForTest({});
    await render(<TripPhotos roomId="r" endedAtMs={Date.now()} />);
    expect(screen.toJSON()).toBeNull();
    expect(rpc.tripAlbum).not.toHaveBeenCalled();
  });
});

it("puts the first three on the card, and swaps the ones you tap", async () => {
  const album: Album = { untilMs: null, open: true, host: false, mineMax: 20, photos: ["1", "2", "3", "4"].map((id) => ({ id, userId: "b", by: "Ben", w: 4, h: 3, atMs: 1 })) };
  usePhotosStore.setState({ albums: { r: album }, thumbs: Object.fromEntries(album.photos.map((p) => [p.id, `file:///${p.id}.jpg`])) });
  await render(<CardScreen />);
  expect(await screen.findByText("Alibaug weekend")).toBeTruthy();
  const on = () => [0, 1, 2, 3].filter((i) => screen.getByTestId(`card-pick-${i}`).props.accessibilityState.checked);
  expect(on()).toEqual([0, 1, 2]);
  await act(async () => fireEvent.press(screen.getByTestId("card-pick-3")));
  expect(on()).toEqual([1, 2, 3]);
  await act(async () => fireEvent.press(screen.getByTestId("card-pick-1")));
  expect(on()).toEqual([2, 3]);
});

it("shares the card only once its photos are drawn", async () => {
  const album: Album = { untilMs: null, open: true, host: false, mineMax: 20, photos: ["1", "2"].map((id) => ({ id, userId: "b", by: "Ben", w: 4, h: 3, atMs: 1 })) };
  usePhotosStore.setState({ albums: { r: album }, thumbs: { "1": "file:///1.jpg", "2": "file:///2.jpg" } });
  // Failing here is enough: the wait before it is what counts.
  jest.mocked(captureRef).mockRejectedValue(new Error("no screen"));
  await render(<CardScreen />);
  await waitFor(() => expect(screen.getAllByTestId("card-photo").map((i) => i.props.source.uri)).toEqual(["file:///full-1.jpg", "file:///full-2.jpg"]));
  await act(async () => void fireEvent.press(screen.getByTestId("card-share")));
  await act(async () => new Promise((r) => setTimeout(r, 200)));
  expect(captureRef).not.toHaveBeenCalled();
  for (const image of screen.getAllByTestId("card-photo")) await fireEvent(image, "load");
  await waitFor(() => expect(captureRef).toHaveBeenCalledTimes(1));
});
