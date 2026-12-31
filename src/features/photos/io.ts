import { Directory, File, Paths } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { Asset, requestPermissionsAsync } from "expo-media-library";
import { Platform } from "react-native";

import { supabase } from "@/lib/supabaseClient";
import { FULL_PX, THUMB_PX, fitWithin } from "./album";

// Everything that touches files or the network for trip photos.
//
//   document/photos/<room>/<id>_t.jpg  small copy, stays with the trip
//   document/photos/<room>/<id>.jpg    full size, only until it's uploaded
//   cache/photos/<room>/<id>.jpg       full size, the system may clear it

const BUCKET = "trip-photos";
/** The bucket takes 1.5 MB. */
const MAX_BYTES = 1_400_000;

export type SendResult = "ok" | "offline" | "refused";

const kept = (roomId: string) => new Directory(Paths.document, "photos", roomId);
const cached = (roomId: string) => new Directory(Paths.cache, "photos", roomId);
const thumbFile = (roomId: string, id: string) => new File(kept(roomId), `${id}_t.jpg`);
const outFile = (roomId: string, id: string) => new File(kept(roomId), `${id}.jpg`);
const fullFile = (roomId: string, id: string) => new File(cached(roomId), `${id}.jpg`);

function ensure(dir: Directory): void {
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
}
function drop(f: File | Directory): void {
  try {
    if (f.exists) f.delete();
  } catch {
    // Already gone, or in use: the next clean-up gets it.
  }
}

export function thumbUri(roomId: string, id: string): string | null {
  const f = thumbFile(roomId, id);
  return f.exists ? f.uri : null;
}

export function fullUri(roomId: string, id: string): string | null {
  for (const f of [fullFile(roomId, id), outFile(roomId, id)]) if (f.exists) return f.uri;
  return null;
}

/**
 * Two fresh JPEGs from a picked photo. Drawing it again is also what leaves
 * its location and camera details behind: neither is copied across.
 */
export async function prepare(uri: string, roomId: string, id: string): Promise<{ w: number; h: number }> {
  ensure(kept(roomId));
  const original = await ImageManipulator.manipulate(uri).renderAsync();
  const size = fitWithin(original.width, original.height, FULL_PX);
  const full = await ImageManipulator.manipulate(original).resize(size).renderAsync();
  let saved = await full.saveAsync({ format: SaveFormat.JPEG, compress: 0.8 });
  for (const compress of [0.6, 0.4]) {
    if (new File(saved.uri).size <= MAX_BYTES) break;
    drop(new File(saved.uri));
    saved = await full.saveAsync({ format: SaveFormat.JPEG, compress });
  }
  const small = await ImageManipulator.manipulate(full).resize(fitWithin(size.width, size.height, THUMB_PX)).renderAsync();
  const smallSaved = await small.saveAsync({ format: SaveFormat.JPEG, compress: 0.75 });
  await new File(saved.uri).move(outFile(roomId, id), { overwrite: true });
  await new File(smallSaved.uri).move(thumbFile(roomId, id), { overwrite: true });
  for (const ref of [original, full, small]) ref.release();
  return { w: size.width, h: size.height };
}

async function headers(): Promise<Record<string, string> | null> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  return token && key ? { Authorization: `Bearer ${token}`, apikey: key } : null;
}
const objectUrl = (kind: "object" | "object/authenticated", path: string) =>
  `${process.env.EXPO_PUBLIC_SUPABASE_URL}/storage/v1/${kind}/${BUCKET}/${path}`;

async function sendFile(file: File, path: string): Promise<SendResult> {
  const auth = await headers();
  if (!auth) return "offline";
  if (!file.exists) return "refused";
  try {
    const res = await file.upload(objectUrl("object", path), {
      httpMethod: "POST",
      headers: { ...auth, "Content-Type": "image/jpeg", "x-upsert": "false" },
      mimeType: "image/jpeg",
    });
    if (res.status < 300) return "ok";
    // It was up already and only the answer got lost.
    if (/Duplicate|already exists/i.test(res.body)) return "ok";
    return res.status >= 500 || res.status === 429 || res.status === 408 ? "offline" : "refused";
  } catch {
    return "offline";
  }
}

/** Both sizes of one photo. */
export async function send(roomId: string, id: string): Promise<SendResult> {
  const small = await sendFile(thumbFile(roomId, id), `${roomId}/${id}_t.jpg`);
  return small === "ok" ? sendFile(outFile(roomId, id), `${roomId}/${id}.jpg`) : small;
}

/** Uploaded: the full size moves to the cache, the small copy stays. */
export async function settle(roomId: string, id: string): Promise<void> {
  const from = outFile(roomId, id);
  if (!from.exists) return;
  ensure(cached(roomId));
  await from.move(fullFile(roomId, id), { overwrite: true }).catch(() => drop(from));
}

/** A new id for files whose place on the server ran out. */
export function rename(roomId: string, from: string, to: string): void {
  thumbFile(roomId, from).rename(`${to}_t.jpg`);
  outFile(roomId, from).rename(`${to}.jpg`);
}

async function download(path: string, dir: Directory, dest: File): Promise<string | null> {
  if (dest.exists) return dest.uri;
  const auth = await headers();
  if (!auth) return null;
  ensure(dir);
  // Under another name until it's whole, so half a photo never shows.
  const part = new File(dir, `${dest.name}.part`);
  try {
    await File.downloadFileAsync(objectUrl("object/authenticated", path), part, { headers: auth, idempotent: true });
    await part.move(dest, { overwrite: true });
    return dest.uri;
  } catch {
    drop(part);
    return null;
  }
}
// One download per photo at a time: the album polls, and two at once would
// write the same file and could delete each other's result.
const inFlight = new Map<string, Promise<string | null>>();
function fetchTo(path: string, dir: Directory, dest: File): Promise<string | null> {
  let p = inFlight.get(path);
  if (!p) {
    p = download(path, dir, dest).finally(() => inFlight.delete(path));
    inFlight.set(path, p);
  }
  return p;
}
export const fetchThumb = (roomId: string, id: string) => fetchTo(`${roomId}/${id}_t.jpg`, kept(roomId), thumbFile(roomId, id));
export const fetchFull = async (roomId: string, id: string) =>
  fullUri(roomId, id) ?? (await fetchTo(`${roomId}/${id}.jpg`, cached(roomId), fullFile(roomId, id)));

export function dropPhoto(roomId: string, id: string): void {
  for (const f of [thumbFile(roomId, id), outFile(roomId, id), fullFile(roomId, id)]) drop(f);
}
export function dropRoom(roomId: string): void {
  drop(kept(roomId));
  drop(cached(roomId));
}
export function dropEverything(): void {
  drop(new Directory(Paths.document, "photos"));
  drop(new Directory(Paths.cache, "photos"));
}

/**
 * Into the phone's gallery. Android 11 and up needs no permission for a
 * picture the app made; older phones ask to save, never to look.
 */
export async function saveToGallery(uri: string): Promise<boolean> {
  try {
    if (Platform.OS === "ios" || Number(Platform.Version) < 30) {
      const p = await requestPermissionsAsync(true);
      if (!p.granted) return false;
    }
    await Asset.create(uri);
    return true;
  } catch {
    return false;
  }
}
