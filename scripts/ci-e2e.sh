#!/usr/bin/env bash
# Runs on the CI emulator (.github/workflows/e2e.yml). The emulator action
# runs its `script` one line per shell, so the steps live here.
set -u
adb shell settings put global hide_error_dialogs 1
adb install -r android/app/build/outputs/apk/release/app-release.apk || exit 1
for p in ACCESS_FINE_LOCATION ACCESS_COARSE_LOCATION POST_NOTIFICATIONS; do
  adb shell pm grant com.buds.app "android.permission.$p"
done

# The drive needs moving pictures and its own settings: only when asked for.
[ $# -gt 0 ] || set -- "e2e/*.e2e.ts"
E2E_DEVICE=emulator-5554 npx e2e run "$@"
rc=$?
adb logcat -d > logcat.txt
# One annotation per step, readable from the run's page without a download.
if [ -f drive-results/report.txt ]; then
  sed -n 's/^FAILED /::error title=drive::/p' drive-results/report.txt
  echo "::notice title=drive::$(sed ':a;N;$!ba;s/\n/%0A/g' drive-results/report.txt)"
  echo "::notice title=frames::$(grep -E 'Total frames|Janky frames|percentile' drive-results/frames.txt | head -7 | tr '\n' ';')"
fi
grep -E "FATAL EXCEPTION|ReactNativeJS.*(Error|error)" logcat.txt | sort | uniq -c | head -5 | sed 's/^/::warning title=logcat::/'
exit "$rc"
