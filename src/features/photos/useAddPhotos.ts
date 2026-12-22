import * as Haptics from "expo-haptics";
import * as ImagePicker from "expo-image-picker";
import { useState } from "react";

import { usePhotosStore } from "@/stores/photosStore";
import { useSessionStore } from "@/stores/sessionStore";
import { showNotice } from "@/stores/uiStore";
import { DEFAULT_MINE_MAX } from "./album";

/**
 * Opens the system's own photo picker, which hands over only what's picked,
 * so Buds never asks to see the gallery. Everything after that happens in
 * the store: leaving the screen doesn't stop it.
 */
export function useAddPhotos(roomId: string): { add: () => Promise<void>; picking: boolean } {
  const [picking, setPicking] = useState(false);

  const add = async () => {
    if (picking) return;
    const { albums, pending } = usePhotosStore.getState();
    const me = useSessionStore.getState().userId;
    const max = albums[roomId]?.mineMax ?? DEFAULT_MINE_MAX;
    const mine =
      (albums[roomId]?.photos ?? []).filter((p) => p.userId === me).length + pending.filter((p) => p.roomId === roomId).length;
    const left = max - mine;
    if (left <= 0) {
      void showNotice(`That's all ${max}`, `Everyone can add ${max} photos to a trip. Take one back to add another.`);
      return;
    }
    setPicking(true);
    try {
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsMultipleSelection: left > 1,
        selectionLimit: left,
        orderedSelection: true,
        quality: 1,
        exif: false,
      });
      if (res.canceled || res.assets.length === 0) return;
      void Haptics.selectionAsync().catch(() => {});
      // Some pickers ignore the limit.
      const picked = res.assets.slice(0, left).map((a) => a.uri);
      void usePhotosStore
        .getState()
        .add(roomId, picked)
        .then((unreadable) => {
          if (unreadable > 0) {
            void showNotice(
              unreadable === 1 ? "One photo couldn't be opened" : `${unreadable} photos couldn't be opened`,
              "It may still be in the cloud. Open it in your gallery first, then add it again.",
            );
          }
        });
    } catch {
      void showNotice("Couldn't open your photos", "Try again in a moment.");
    } finally {
      setPicking(false);
    }
  };
  return { add, picking };
}
