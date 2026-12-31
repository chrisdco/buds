import { useCallback, useMemo } from "react";

import { planRouteMap, saveRouteMap } from "@/services/map/offlinePacks";
import { useRouteMapStore } from "@/stores/routeMapStore";
import { useUiStore } from "@/stores/uiStore";
import type { RouteResult } from "@/types/contracts";

/** The trip and where the road ends: driving along it keeps the same key. */
function keyOf(roomId: string | undefined, route: RouteResult | undefined): string | null {
  const end = route?.coords[route.coords.length - 1];
  return roomId && end ? `${roomId}:${end[0].toFixed(3)},${end[1].toFixed(3)}` : null;
}

/** "Save the map for this route": asked once with the size, then a quiet progress line. */
export function useRouteMap(
  roomId: string | undefined,
  route: RouteResult | undefined,
): { sub: string; onPress?: () => void } | null {
  const save = useRouteMapStore((s) => s.save);
  const usable = route != null && route.source !== "straightline";
  const key = usable ? keyOf(roomId, route) : null;
  const now = save && roomId && save.key.startsWith(`${roomId}:`) && (key == null || save.key === key) ? save : null;
  const failed = now?.state === "failed" ? now : null;

  const start = useCallback(() => {
    if (!key || !route) return;
    void (async () => {
      const plan = failed?.plan ?? planRouteMap(route.coords);
      const left = failed ? Math.max(1, Math.round(plan.mb * (1 - failed.done / Math.max(1, failed.total)))) : plan.mb;
      const ok = await useUiStore.getState().requestConfirm({
        title: failed ? "Finish saving the map?" : "Save the map for this route?",
        body: `About ${left} MB${failed ? " left" : ""}. Wi-Fi is best.${
          plan.partial ? " The route is very long, so this covers the first part." : ""
        } The map then works without internet. Seeing your buds move still needs it.`,
        confirmLabel: "Save map",
        destructive: false,
      });
      if (!ok) return;
      const store = useRouteMapStore.getState();
      store.begin(key, plan);
      const saved = await saveRouteMap(plan, (done) => store.update(plan, { done }));
      store.update(plan, { state: saved ? "saved" : "failed" });
    })();
  }, [key, route, failed]);

  return useMemo(() => {
    if (now?.state === "saving") return { sub: `Saving, ${Math.round((now.done / Math.max(1, now.total)) * 100)}%` };
    if (now?.state === "saved") return { sub: "Saved until this trip ends" };
    if (!key) return null;
    if (now?.state === "failed") return { sub: "Didn't finish. Try again on a better connection", onPress: start };
    return { sub: "For parts without internet", onPress: start };
  }, [now, key, start]);
}
