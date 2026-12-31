import AsyncStorage from "@react-native-async-storage/async-storage";

import { countLabel, fitWithin, mergeAlbum, type Album, type AlbumPhoto } from "@/features/photos/album";
import * as io from "@/features/photos/io";
import { roomsRpc } from "@/services/rpc/rooms";
import { usePhotosStore } from "@/stores/photosStore";

jest.mock("@/features/photos/io");
jest.mock("@/services/rpc/rooms", () => ({
  roomsRpc: { tripAlbum: jest.fn(), addTripPhoto: jest.fn(), finishTripPhoto: jest.fn(), removeTripPhoto: jest.fn(), reportTripPhoto: jest.fn() },
}));

const files = io as jest.Mocked<typeof io>;
const rpc = roomsRpc as unknown as Record<string, jest.Mock>;
const photo = (id: string, atMs = 1): AlbumPhoto => ({ id, userId: "u", by: "Asha", w: 4, h: 3, atMs });
const album = (ids: string[], over: Partial<Album> = {}): Album => ({ untilMs: null, open: true, host: false, mineMax: 20, photos: ids.map((i) => photo(i)), ...over });
const answer = (ids: string[], over = {}) => ({
  ok: true, until: null, open: true, host: false, mine_max: 20,
  photos: ids.map((id) => ({ id, user_id: "u", by: "Asha", w: 4, h: 3, at: "2026-12-20T10:00:00Z" })), ...over,
});
const settle = async () => {
  for (let i = 0; i < 60; i++) await Promise.resolve();
};
const s = () => usePhotosStore.getState();

beforeEach(async () => {
  jest.useFakeTimers();
  for (const f of [...Object.values(io), ...Object.values(rpc)]) if (jest.isMockFunction(f)) f.mockReset();
  await s().wipe();
  await AsyncStorage.clear();
  files.thumbUri.mockImplementation((_r, id) => `file:///${id}_t.jpg`);
  files.prepare.mockResolvedValue({ w: 1600, h: 1200 });
  files.send.mockResolvedValue("ok");
  files.settle.mockResolvedValue();
  rpc.addTripPhoto.mockResolvedValue({ ok: true, ready: false });
  rpc.finishTripPhoto.mockResolvedValue({ ok: true });
  rpc.removeTripPhoto.mockResolvedValue({ ok: true });
});
afterEach(() => jest.useRealTimers());

describe("album", () => {
  it("drops this phone's copy of a photo that was taken back", () => {
    expect(mergeAlbum(album(["a", "b"]), album(["b"]), 10)).toEqual({ album: album(["b"]), gone: ["a"] });
  });
  it("keeps the small copies once the album has closed", () => {
    const { album: a, gone } = mergeAlbum(album(["a"]), album([], { open: false, untilMs: 5 }), 10);
    expect([a.photos.length, a.open, gone]).toEqual([1, false, []]);
  });
  it("keeps one that finished while the answer was on its way", () => {
    const prev = { ...album([]), photos: [photo("late", 100)] };
    expect(mergeAlbum(prev, album(["x"]), 120, 90)).toMatchObject({ album: { photos: [{ id: "x" }, { id: "late" }] }, gone: [] });
  });
  it("shrinks to fit, never up", () => {
    expect(fitWithin(4000, 3000, 1600)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(3000, 4000, 1600)).toEqual({ width: 1200, height: 1600 });
    expect(fitWithin(300, 200, 1600)).toEqual({ width: 300, height: 200 });
  });
  it("counts photos and people", () => {
    expect(countLabel([{ userId: "a" }])).toBe("1 photo");
    expect(countLabel([{ userId: "a" }, { userId: "b" }])).toBe("2 photos from 2 buds");
  });
});

describe("sending", () => {
  it("goes up, then sits in the album", async () => {
    await s().add("r", ["file:///1", "file:///2", "file:///3"]);
    await settle();
    expect(s().pending).toEqual([]);
    expect(s().albums.r.photos).toHaveLength(3);
    expect(files.send).toHaveBeenCalledTimes(3);
  });

  it("waits out a lost signal and carries on by itself", async () => {
    files.send.mockResolvedValueOnce("offline");
    await s().add("r", ["file:///1"]);
    await settle();
    expect(s().pending).toMatchObject([{ state: "waiting" }]);
    jest.advanceTimersByTime(5_000);
    await settle();
    expect(s().pending).toEqual([]);
    expect(s().albums.r.photos).toHaveLength(1);
  });

  it("counts one lost signal once, however many photos met it", async () => {
    files.send.mockResolvedValue("offline");
    await s().add("r", ["1", "2", "3", "4", "5", "6"].map((n) => `file:///${n}`));
    await settle();
    await settle();
    expect(s().pending.every((p) => p.state === "waiting")).toBe(true);
    files.send.mockResolvedValue("ok");
    jest.advanceTimersByTime(5_000);
    for (let i = 0; i < 6; i++) await settle();
    expect(s().pending).toEqual([]);
    expect(s().albums.r.photos).toHaveLength(6);
  });

  it("carries on after the app was closed halfway", async () => {
    await AsyncStorage.setItem("buds.photoQueue", JSON.stringify([{ id: "p", roomId: "r", w: 1, h: 1, placedMs: Date.now(), state: "sending" }]));
    await s().hydrate();
    await settle();
    expect(rpc.finishTripPhoto).toHaveBeenCalledWith("p");
    expect(s().albums.r.photos.map((p) => p.id)).toEqual(["p"]);
  });

  it("asks for a new place when the old one ran out, and sends it once", async () => {
    await AsyncStorage.setItem("buds.photoQueue", JSON.stringify([{ id: "old", roomId: "r", w: 1, h: 1, placedMs: Date.now() - 3_600_000, state: "waiting" }]));
    await s().hydrate();
    await settle();
    expect(files.rename).toHaveBeenCalledTimes(1);
    expect(rpc.addTripPhoto).toHaveBeenCalledTimes(1);
    expect(rpc.addTripPhoto.mock.calls[0][1]).not.toBe("old");
    expect(s().albums.r.photos).toHaveLength(1);
  });

  it("stops, and says why, when the album won't take more", async () => {
    rpc.addTripPhoto.mockResolvedValue({ ok: false, error: "album_full" });
    await s().add("r", ["file:///1"]);
    await settle();
    expect([s().pending, s().problem.r]).toEqual([[], "album_full"]);
    expect(files.dropPhoto).toHaveBeenCalled();
  });

  it("takes a photo back off the server when it's cancelled on its way up", async () => {
    let sent!: (r: "ok") => void;
    files.send.mockReturnValue(new Promise((r) => (sent = r)));
    await s().add("r", ["file:///1"]);
    await settle();
    const { id } = s().pending[0];
    s().cancel(id);
    sent("ok");
    await settle();
    expect(rpc.removeTripPhoto).toHaveBeenCalledWith(id);
    expect(rpc.finishTripPhoto).not.toHaveBeenCalled();
    expect(s().albums.r).toBeUndefined();
  });

  it("skips a photo it can't read and sends the rest", async () => {
    files.prepare.mockRejectedValueOnce(new Error("bad file"));
    expect(await s().add("r", ["file:///1", "file:///2"])).toBe(1);
    await settle();
    expect(s().albums.r.photos).toHaveLength(1);
    expect(s().preparing.r).toBe(0);
  });

  it("writes nothing back after everything was deleted", async () => {
    let sent!: (r: "ok") => void;
    files.send.mockReturnValue(new Promise((r) => (sent = r)));
    await s().add("r", ["file:///1"]);
    await settle();
    await s().wipe();
    sent("ok");
    await settle();
    expect([s().albums, s().pending]).toEqual([{}, []]);
  });
});

describe("loading", () => {
  it("fetches only the small copies it lacks", async () => {
    files.thumbUri.mockImplementation((_r, id) => (id === "a" ? "file:///a" : null));
    files.fetchThumb.mockImplementation(async (_r, id) => `file:///${id}`);
    rpc.tripAlbum.mockResolvedValue(answer(["a", "b"]));
    await s().load("r");
    expect(files.fetchThumb.mock.calls).toEqual([["r", "b"]]);
    expect(s().thumbs).toEqual({ a: "file:///a", b: "file:///b" });
  });

  it("forgets an open album you were removed from, but keeps an old one", async () => {
    rpc.tripAlbum.mockResolvedValueOnce(answer(["a"]));
    await s().load("r");
    rpc.tripAlbum.mockResolvedValueOnce(answer(["b"], { until: "2020-01-01T00:00:00Z", open: false }));
    await s().load("old");
    rpc.tripAlbum.mockResolvedValue({ ok: false, error: "not_member" });
    await s().load("r");
    await s().load("old");
    expect(Object.keys(s().albums)).toEqual(["old"]);
  });

  it("keeps what's there when there's no signal", async () => {
    rpc.tripAlbum.mockResolvedValueOnce(answer(["a"]));
    await s().load("r");
    rpc.tripAlbum.mockResolvedValue({ ok: false, error: "network" });
    await s().load("r");
    expect([s().albums.r.photos.length, s().problem.r]).toEqual([1, "network"]);
  });

  it("only drops a photo here when the server agreed", async () => {
    rpc.tripAlbum.mockResolvedValueOnce(answer(["a"]));
    await s().load("r");
    rpc.reportTripPhoto.mockResolvedValueOnce({ ok: false, error: "network" });
    expect(await s().remove("r", "a", "report")).toBe(false);
    expect(s().albums.r.photos).toHaveLength(1);
    rpc.reportTripPhoto.mockResolvedValueOnce({ ok: true });
    expect(await s().remove("r", "a", "report")).toBe(true);
    expect(s().albums.r.photos).toHaveLength(0);
  });
});
