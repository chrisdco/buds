#!/usr/bin/env bash
# Runs on the CI emulator (.github/workflows/e2e.yml). The emulator action
# runs its `script` one line per shell, so the steps live here.
set -u
adb shell settings put global hide_error_dialogs 1
adb install -r android/app/build/outputs/apk/release/app-release.apk
grant() {
  for p in ACCESS_FINE_LOCATION ACCESS_COARSE_LOCATION POST_NOTIFICATIONS; do
    adb shell pm grant com.buds.app "android.permission.$p"
  done
}
grant

# Maestro first: after the e2e package ran, its driver install failed
# ("Broken pipe"), and this order matches the suite it replaces.
start=$(date +%s)
maestro test .maestro/suite.yml --format junit --output maestro-report.xml \n  --test-output-dir maestro-out --debug-output maestro-debug
m_rc=$?
echo "::notice title=Maestro::exit $m_rc in $(( $(date +%s) - start ))s"

# Pilot: the same flows in the e2e package (e2e/), timed against Maestro on
# the same emulator and APK, from a cleared app like Maestro's.
adb shell pm clear com.buds.app
grant
start=$(date +%s)
E2E_DEVICE=emulator-5554 npx e2e run
e2e_rc=$?
echo "::notice title=e2e package::exit $e2e_rc in $(( $(date +%s) - start ))s"

adb logcat -d > logcat.txt
[ "$e2e_rc" -eq 0 ] && [ "$m_rc" -eq 0 ]
