import { useEffect, useState } from "react";
import { AppState } from "react-native";

import { answerNextAsk } from "@/features/room/arrivalWatch";
import { useUiStore } from "@/stores/uiStore";
import { useWatchStore } from "@/stores/watchStore";

/**
 * Puts waiting "tell me when you arrive" requests in front of the user, one
 * at a time, whenever the app is in front and no other question is showing.
 */
export function useWatchAsks(): void {
  const askCount = useWatchStore((s) => s.asks.length);
  const confirmOpen = useUiStore((s) => s.confirm != null);
  const [active, setActive] = useState(AppState.currentState === "active");

  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => setActive(s === "active"));
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (askCount === 0 || confirmOpen || !active) return;
    void answerNextAsk();
  }, [askCount, confirmOpen, active]);
}
