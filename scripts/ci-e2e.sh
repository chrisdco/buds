#!/usr/bin/env bash
# Runs on the CI emulator (.github/workflows/e2e.yml). The emulator action
# runs its `script` one line per shell, so the steps live here.
set -u
adb shell settings put global hide_error_dialogs 1
adb install -r android/app/build/outputs/apk/release/app-release.apk || exit 1
for p in ACCESS_FINE_LOCATION ACCESS_COARSE_LOCATION POST_NOTIFICATIONS; do
  adb shell pm grant com.buds.app "android.permission.$p"
done

E2E_DEVICE=emulator-5554 npx e2e run
rc=$?
adb logcat -d > logcat.txt
exit "$rc"
