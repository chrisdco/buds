import AsyncStorage from "@react-native-async-storage/async-storage";
import { AppState } from "react-native";
import { create } from "zustand";

import { DEFAULT_MINE_MAX, fromServer, isOpen, mergeAlbum, type Album } from "@/features/photos/album";
import * as io from "@/features/photos/io";
import { randomUuid } from "@/lib/ids";
import { roomsRpc } from "@/services/rpc/rooms";
import { useSessionStore } from "@/stores/sessionStore";
import type { RpcError } from "@/types/contracts";

// Trip photos on this phone: what each album holds, and the photos still on
// their way up. The queue is saved, so closing the app or losing signal
// halfway loses nothing: it carries on at the next start.

const ALBUM_KEY = "buds.album.";
const QUEUE_KEY = "buds.photoQueue";
/** The server lets go of an unfinished place after an hour (0023). */
const PLACE_MS = 50 * 60_000;
const LANES = 2;
const RETRY_MS = [5_000, 20_000, 60_000, 300_000];
const FETCH_LANES = 4;

export interface PendingPhoto {
  id: string;
  roomId: string;
  w: number;
  h: number;
  /** When the server first gave it a place. */
  placedMs: number | null;
  state: "sending" | "waiting";
}

interface PhotosState {
  albums: Record<string, Album>;
  /** Small copies on this phone, by photo id. */
  thumbs: Record<string, string>;
  pending: PendingPhoto[];
  /** Why a trip's album couldn't be read last time. */
  problem: Record<string, RpcError | null>;
  /** Photos being shrunk before they join the queue, per trip. */
  preparing: Record<string, number>;
  hydrate: () => Promise<void>;
  load: (roomId: string) => Promise<void>;
  /** Shrinks and queues picked photos; how many couldn't be read. */
  add: (roomId: string, uris: string[]) => Promise<number>;
  retry: () => void;
  /** Drops a photo that hasn't gone up yet. */
  cancel: (id: string) => void;
  /** Take back (yours, or any if you host), or report. False: no signal. */
  remove: (roomId: string, id: string, how: "remove" | "report") => Promise<boolean>;
  /** Remembers what went into the gallery, so "Save all" never doubles up. */
  markSaved: (roomId: string, id: string) => void;
  /** This phone's side only: "Remove from history". */
  forget: (roomId: string) => Promise<void>;
  wipe: () => Promise<void>;
}

const sending = new Set<string>();
/** Bumped by a wipe, so work in flight can't write anything back. */
let era = 0;
let failures = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
let hydrated: Promise<void> | null = null;

const saveAlbum = (roomId: string, album: Album) =>
  AsyncStorage.setItem(ALBUM_KEY + roomId, JSON.stringify(album)).catch(() => {});

export const usePhotosStore = create<PhotosState>()((set, get) => {
  const setPending = (pending: PendingPhoto[]) => {
    set({ pending });
    void AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(pending)).catch(() => {});
  };
  const patch = (id: string, p: Partial<PendingPhoto>) =>
    setPending(get().pending.map((x) => (x.id === id ? { ...x, ...p } : x)));
  const withoutThumb = (ids: string[]) => {
    const thumbs = { ...get().thumbs };
    for (const id of ids) delete thumbs[id];
    return thumbs;
  };
  const setAlbum = (roomId: string, album: Album) => {
    set({ albums: { ...get().albums, [roomId]: album } });
    void saveAlbum(roomId, album);
  };

  /** Sends one photo as far as it will go. */
  const run = async (item: PendingPhoto, claim: (id: string) => void): Promise<void> => {
    const mine = era;
    let { id } = item;
    const alive = () => era === mine && get().pending.some((p) => p.id === id);
    const giveUp = (why: RpcError) => {
      if (!alive()) return;
      io.dropPhoto(item.roomId, id);
      set({ thumbs: withoutThumb([id]), problem: { ...get().problem, [item.roomId]: why } });
      setPending(get().pending.filter((p) => p.id !== id));
    };
    const wait = () => {
      if (!alive()) return;
      patch(id, { state: "waiting" });
      // One failure per round, not per photo: they all met the same dead spot.
      if (timer) return;
      failures += 1;
      timer = setTimeout(() => get().retry(), RETRY_MS[Math.min(failures, RETRY_MS.length) - 1]);
    };

    if (item.placedMs != null && Date.now() - item.placedMs > PLACE_MS) {
      const fresh = randomUuid();
      io.rename(item.roomId, id, fresh);
      const uri = io.thumbUri(item.roomId, fresh);
      const thumbs = withoutThumb([id]);
      if (uri) thumbs[fresh] = uri;
      set({ thumbs });
      claim(fresh);
      patch(id, { id: fresh, placedMs: null });
      id = fresh;
    }

    const place = await roomsRpc.addTripPhoto(item.roomId, id, item.w, item.h);
    if (!alive()) return;
    if (!place.ok) return place.error === "network" || place.error === "not_authenticated" ? wait() : giveUp(place.error);
    if (!place.ready) {
      if (get().pending.find((p) => p.id === id)?.placedMs == null) patch(id, { placedMs: Date.now() });
      const sent = await io.send(item.roomId, id);
      if (!alive()) {
        // Taken back while it was going up.
        if (era === mine) void roomsRpc.removeTripPhoto(id);
        return;
      }
      if (sent === "offline") return wait();
      if (sent === "refused") return giveUp("not_uploaded");
      const done = await roomsRpc.finishTripPhoto(id);
      if (!alive()) {
        if (era === mine) void roomsRpc.removeTripPhoto(id);
        return;
      }
      if (!done.ok) return done.error === "network" ? wait() : giveUp(done.error);
    }
    failures = 0;
    await io.settle(item.roomId, id);
    if (!alive()) return;
    const me = useSessionStore.getState();
    const album = get().albums[item.roomId] ?? { untilMs: null, open: true, host: false, mineMax: DEFAULT_MINE_MAX, photos: [] };
    if (!album.photos.some((p) => p.id === id)) {
      const photo = { id, userId: me.userId ?? "", by: me.displayName, w: item.w, h: item.h, atMs: Date.now() };
      setAlbum(item.roomId, { ...album, photos: [...album.photos, photo] });
    }
    setPending(get().pending.filter((p) => p.id !== id));
  };

  const pump = () => {
    while (sending.size < LANES) {
      const next = get().pending.find((p) => p.state === "sending" && !sending.has(p.id));
      if (!next) return;
      // A photo can change id on the way; both count as taken until it's done.
      const claimed: string[] = [];
      const claim = (id: string) => {
        claimed.push(id);
        sending.add(id);
      };
      claim(next.id);
      void run(next, claim)
        .catch(() => claimed.forEach((id) => patch(id, { state: "waiting" })))
        .finally(() => {
          for (const id of claimed) sending.delete(id);
          pump();
        });
    }
  };

  /** Small copies this phone doesn't have yet, a few at a time. */
  const fillThumbs = async (roomId: string) => {
    const mine = era;
    const missing = (get().albums[roomId]?.photos ?? []).filter((p) => !get().thumbs[p.id]);
    const found: Record<string, string> = {};
    const fetchList = missing.filter((p) => {
      const uri = io.thumbUri(roomId, p.id);
      if (uri) found[p.id] = uri;
      return !uri;
    });
    if (Object.keys(found).length > 0) set({ thumbs: { ...get().thumbs, ...found } });
    if (!isOpen(get().albums[roomId], Date.now())) return;
    const lane = async () => {
      for (let p = fetchList.shift(); p; p = fetchList.shift()) {
        const { id } = p;
        const uri = await io.fetchThumb(roomId, id);
        if (era !== mine) return io.dropPhoto(roomId, id);
        // Taken back while it was on its way down.
        if (!get().albums[roomId]?.photos.some((x) => x.id === id)) io.dropPhoto(roomId, id);
        else if (uri) set({ thumbs: { ...get().thumbs, [id]: uri } });
      }
    };
    await Promise.all(Array.from({ length: FETCH_LANES }, lane));
  };

  return {
    albums: {},
    thumbs: {},
    pending: [],
    problem: {},
    preparing: {},

    hydrate: () =>
      (hydrated ??= (async () => {
        const mine = era;
        try {
          const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(ALBUM_KEY));
          const rows = await AsyncStorage.multiGet([...keys, QUEUE_KEY]);
          if (era !== mine) return;
          const albums: Record<string, Album> = {};
          const thumbs: Record<string, string> = {};
          let pending: PendingPhoto[] = [];
          for (const [key, raw] of rows) {
            if (!raw) continue;
            try {
              if (key === QUEUE_KEY) {
                pending = (JSON.parse(raw) as PendingPhoto[]).filter((p) => io.thumbUri(p.roomId, p.id));
                continue;
              }
              const roomId = key.slice(ALBUM_KEY.length);
              const album = JSON.parse(raw) as Album;
              albums[roomId] = album;
              for (const p of album.photos) {
                const uri = io.thumbUri(roomId, p.id);
                if (uri) thumbs[p.id] = uri;
              }
            } catch {
              // One bad row loses one album, not all of them.
            }
          }
          for (const p of pending) thumbs[p.id] = io.thumbUri(p.roomId, p.id)!;
          // Anything loaded meanwhile is newer.
          set({
            albums: { ...albums, ...get().albums },
            thumbs: { ...thumbs, ...get().thumbs },
            pending: [...pending.filter((p) => !get().pending.some((x) => x.id === p.id)), ...get().pending],
          });
          get().retry();
        } catch {
          // Photos are an extra: the app starts without them.
        }
      })()),

    load: async (roomId) => {
      await get().hydrate();
      const mine = era;
      const askedMs = Date.now();
      const res = await roomsRpc.tripAlbum(roomId);
      if (era !== mine) return;
      set({ problem: { ...get().problem, [roomId]: res.ok ? null : res.error } });
      const prev = get().albums[roomId];
      if (!res.ok) {
        // Removed from the trip while its album was open: the copies go too.
        if (res.error === "not_member" && isOpen(prev, Date.now())) await get().forget(roomId);
        return;
      }
      const { album, gone } = mergeAlbum(prev, fromServer(res), Date.now(), askedMs);
      for (const id of gone) io.dropPhoto(roomId, id);
      if (gone.length > 0) set({ thumbs: withoutThumb(gone) });
      setAlbum(roomId, album);
      await fillThumbs(roomId);
    },

    add: async (roomId, uris) => {
      await get().hydrate();
      const mine = era;
      let unreadable = 0;
      const count = (by: number) =>
        set({ preparing: { ...get().preparing, [roomId]: Math.max(0, (get().preparing[roomId] ?? 0) + by) } });
      count(uris.length);
      // One at a time: each is a full camera photo in memory.
      for (const uri of uris) {
        const id = randomUuid();
        try {
          const size = await io.prepare(uri, roomId, id);
          if (era !== mine) return 0;
          const thumb = io.thumbUri(roomId, id);
          if (thumb) set({ thumbs: { ...get().thumbs, [id]: thumb } });
          setPending([...get().pending, { id, roomId, ...size, placedMs: null, state: "sending" }]);
          pump();
        } catch {
          io.dropPhoto(roomId, id);
          unreadable += 1;
        } finally {
          if (era === mine) count(-1);
        }
      }
      return unreadable;
    },

    retry: () => {
      if (timer) clearTimeout(timer);
      timer = null;
      if (get().pending.some((p) => p.state === "waiting")) {
        setPending(get().pending.map((p) => (p.state === "waiting" ? { ...p, state: "sending" } : p)));
      }
      pump();
    },

    cancel: (id) => {
      const item = get().pending.find((p) => p.id === id);
      if (!item) return;
      setPending(get().pending.filter((p) => p.id !== id));
      set({ thumbs: withoutThumb([id]) });
      io.dropPhoto(item.roomId, id);
      if (item.placedMs != null && !sending.has(id)) void roomsRpc.removeTripPhoto(id);
    },

    remove: async (roomId, id, how) => {
      const res = await (how === "remove" ? roomsRpc.removeTripPhoto(id) : roomsRpc.reportTripPhoto(id));
      // Already gone is what was asked for.
      if (!res.ok && res.error !== "not_found") return false;
      io.dropPhoto(roomId, id);
      set({ thumbs: withoutThumb([id]) });
      const album = get().albums[roomId];
      if (album) setAlbum(roomId, { ...album, photos: album.photos.filter((p) => p.id !== id) });
      return true;
    },

    markSaved: (roomId, id) => {
      const album = get().albums[roomId];
      if (album && !album.saved?.includes(id)) setAlbum(roomId, { ...album, saved: [...(album.saved ?? []), id] });
    },

    forget: async (roomId) => {
      const ids = [...(get().albums[roomId]?.photos ?? []), ...get().pending.filter((p) => p.roomId === roomId)].map((p) => p.id);
      const albums = { ...get().albums };
      delete albums[roomId];
      set({ albums, thumbs: withoutThumb(ids) });
      setPending(get().pending.filter((p) => p.roomId !== roomId));
      io.dropRoom(roomId);
      await AsyncStorage.removeItem(ALBUM_KEY + roomId).catch(() => {});
    },

    wipe: async () => {
      era += 1;
      if (timer) clearTimeout(timer);
      timer = null;
      failures = 0;
      set({ albums: {}, thumbs: {}, pending: [], problem: {}, preparing: {} });
      io.dropEverything();
      hydrated = null;
    },
  };
});

/** Picks the queue up at start and whenever the app comes back. */
export function startPhotos(): () => void {
  void usePhotosStore.getState().hydrate();
  const sub = AppState.addEventListener("change", (s) => {
    if (s === "active") usePhotosStore.getState().retry();
  });
  return () => sub.remove();
}
