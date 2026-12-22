package expo.modules.appnightmode

import android.app.UiModeManager
import android.content.Context
import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Tells Android which theme Buds itself uses. Android remembers it between
 * runs, so the launch screen, drawn before any of our code, matches a
 * light or dark picked in the app. Appearance.setColorScheme can't do that:
 * it only lasts while the app runs.
 *
 * Android 12 and later. Before that there's no such setting, and the launch
 * screen follows the phone.
 */
class AppNightModeModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("AppNightMode")

    Function("set") { theme: String ->
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        val context = appContext.reactContext ?: return@Function
        val manager = context.getSystemService(Context.UI_MODE_SERVICE) as UiModeManager
        manager.setApplicationNightMode(
          when (theme) {
            "light" -> UiModeManager.MODE_NIGHT_NO
            "dark" -> UiModeManager.MODE_NIGHT_YES
            // Clears our choice: back to following the phone.
            else -> UiModeManager.MODE_NIGHT_AUTO
          }
        )
      }
    }
  }
}
