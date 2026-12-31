import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { planRouteMap, saveRouteMap } from "@/services/map/offlinePacks";
import { useUiStore } from "@/stores/uiStore";
import type { RouteResult } from "@/types/contracts";

type Saving = { roomId: string; state: "saving"; done: number; total: number } | { roomId: string; state: "saved" | "failed" };

/** "Save the map for this route": asked once with the size, then a quiet progress line. */
export function useRouteMap(
  roomId: string | undefined,
  route: RouteResult | undefined,
): { sub: string; onPress?: () => void } | null {
  const [saving, setSaving] = useState<Saving | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const usable = route != null && route.source !== "straightline";
  const now = saving && saving.roomId === roomId ? saving : null;

  const start = useCallback(() => {
    if (!roomId || !route) return;
    void (async () => {
      const plan = planRouteMap(route.coords);
      const ok = await useUiStore.getState().requestConfirm({
        title: "Save the map for this route?",
        body: `About ${plan.mb} MB. Wi-Fi is best.${
          plan.partial ? " The route is very long, so this covers the first part." : ""
        } The map then works without internet. Seeing your buds move still needs it.`,
        confirmLabel: "Save map",
        destructive: false,
      });
      if (!ok) return;
      const put = (s: Saving) => mounted.current && setSaving(s);
      put({ roomId, state: "saving", done: 0, total: plan.boxes.length });
      const saved = await saveRouteMap(plan, (done, total) => put({ roomId, state: "saving", done, total }));
      put({ roomId, state: saved ? "saved" : "failed" });
    })();
  }, [roomId, route]);

  return useMemo(() => {
    if (now?.state === "saving") return { sub: `Saving, ${Math.round((now.done / Math.max(1, now.total)) * 100)}%` };
    if (!usable) return null;
    if (now?.state === "saved") return { sub: "Saved until this trip ends", onPress: start };
    if (now?.state === "failed") return { sub: "Didn't finish. Try again on a better connection", onPress: start };
    return { sub: "For parts without internet", onPress: start };
  }, [now, usable, start]);
}
