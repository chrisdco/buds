import * as Notifications from "expo-notifications";
import { useEffect, useState } from "react";
import { AppState } from "react-native";

/**
 * Whether the phone lets Buds notify. Re-read whenever the app comes back,
 * because the fix happens in the phone's settings. null = not known yet.
 */
export function useNotificationAccess(): boolean | null {
  const [allowed, setAllowed] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    const read = () =>
      void Notifications.getPermissionsAsync()
        .then((p) => live && setAllowed(p.granted))
        .catch(() => {});
    read();
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") read();
    });
    return () => {
      live = false;
      sub.remove();
    };
  }, []);
  return allowed;
}
