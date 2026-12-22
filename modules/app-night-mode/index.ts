import { requireOptionalNativeModule } from "expo";

const native = requireOptionalNativeModule<{ set: (theme: "system" | "light" | "dark") => void }>("AppNightMode");

/**
 * Has Android remember the app's theme for its next launch screen. Does
 * nothing on iOS, web, Android 11 and older, or a build without the module.
 */
export function rememberThemeForLaunch(theme: "system" | "light" | "dark"): void {
  native?.set(theme);
}
