import AsyncStorage from "@react-native-async-storage/async-storage";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";

import { serverNowMs } from "@/lib/time";
import { sendEvt } from "@/services/realtime/roomChannel";
import { roomsRpc } from "@/services/rpc/rooms";
import { useSessionStore } from "@/stores/sessionStore";

const PX = 256;
/** The server takes 60,000 characters. */
const MAX_CHARS = 55_000;
const PREFIX = "data:image/jpeg;base64,";
const SENT_KEY = "buds.faceSent";

/** The middle square of a picture: some phones hand it back uncropped. */
export function centerSquare(w: number, h: number): { originX: number; originY: number; width: number; height: number } {
  const side = Math.min(w, h);
  return { originX: Math.floor((w - side) / 2), originY: Math.floor((h - side) / 2), width: side, height: side };
}

/**
 * The system's own picker and crop screen, then a small fresh JPEG: drawing
 * it again leaves the photo's location and camera details behind.
 */
export async function choosePhoto(): Promise<"ok" | "canceled" | "failed"> {
  try {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 1,
      exif: false,
    });
    if (res.canceled || !res.assets[0]) return "canceled";
    const original = await ImageManipulator.manipulate(res.assets[0].uri).renderAsync();
    const small = await ImageManipulator.manipulate(original)
      .crop(centerSquare(original.width, original.height))
      .resize({ width: PX, height: PX })
      .renderAsync();
    let photo: string | null = null;
    for (const compress of [0.8, 0.6, 0.4]) {
      const { base64 } = await small.saveAsync({ format: SaveFormat.JPEG, compress, base64: true });
      if (base64 && base64.length <= MAX_CHARS) {
        photo = base64.replace(/\s/g, "");
        break;
      }
    }
    original.release();
    small.release();
    if (!photo) return "failed";
    useSessionStore.getState().setPhoto(PREFIX + photo);
    return "ok";
  } catch {
    return "failed";
  }
}

let busy = false;
let again = false;

/**
 * Tells the server which face you picked, once per choice. No signal: the
 * next time the app opens tries again, since what was sent is written down
 * only after a yes.
 */
export async function syncMyFace(): Promise<void> {
  if (busy) {
    again = true;
    return;
  }
  busy = true;
  try {
    do {
      again = false;
      const { userId, avatar, photo } = useSessionStore.getState();
      if (!userId) return;
      const mark = `${userId}|${avatar ?? "auto"}|${avatar === "photo" ? `${photo?.length}${photo?.slice(-40)}` : ""}`;
      const sent = await AsyncStorage.getItem(SENT_KEY);
      // Never picked one: nothing to tell.
      if (sent === mark || (avatar === null && !sent?.startsWith(userId))) continue;
      const res = await roomsRpc.saveFace(
        avatar === null ? "auto" : String(avatar),
        avatar === "photo" ? photo?.slice(PREFIX.length) : undefined,
      );
      if (res.ok && useSessionStore.getState().userId === userId) {
        await AsyncStorage.setItem(SENT_KEY, mark);
        // On a trip right now: they see it at once.
        sendEvt({ k: "face", u: userId, t: serverNowMs() });
      }
    } while (again);
  } catch {
    // Next time.
  } finally {
    busy = false;
  }
}
