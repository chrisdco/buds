#!/usr/bin/env bash
# Runs on the CI emulator (.github/workflows/e2e.yml). The emulator action
# runs its `script` one line per shell, so the steps live here.
set -u
adb shell settings put global hide_error_dialogs 1
adb install -r android/app/build/outputs/apk/release/app-release.apk || exit 1
for p in ACCESS_FINE_LOCATION ACCESS_COARSE_LOCATION POST_NOTIFICATIONS; do
  adb shell pm grant com.buds.app "android.permission.$p"
done
# "Keep Buds running?" answered yes, or it pops up in the middle of a step.
adb shell dumpsys deviceidle whitelist +com.buds.app

# The drive needs moving pictures and its own settings: only when asked for.
[ $# -gt 0 ] || set -- "e2e/*.e2e.ts"
E2E_DEVICE=emulator-5554 npx e2e run "$@"
rc=$?
adb logcat -d > logcat.txt
# One annotation per step, readable from the run's page without a download.
if [ -f drive-results/report.txt ]; then
  sed -n 's/^FAILED /::error title=drive::/p' drive-results/report.txt
  echo "::notice title=drive::$(sed ':a;N;$!ba;s/\n/%0A/g' drive-results/report.txt)"
  echo "::notice title=frames::$(tr '\n' ';' < drive-results/frames.txt)"
fi
# Only the app's own crashes: the emulator's system apps crash by themselves.
grep -A6 "Process: com.buds.app" logcat.txt | head -14 | sed 's/^/::error title=app crash::/'
# The emulator itself going down (its system process restarts): say what did it.
if grep -qE "IN SYSTEM PROCESS|Watchdog.*(KILLING|GOODBYE)|Zygote.*Exit zygote" logcat.txt; then
  echo "== emulator crash"
  grep -nE "IN SYSTEM PROCESS|Watchdog|Exit zygote|lowmemorykiller|Fatal signal|>>> .* <<<" logcat.txt | cut -c1-220 | head -30
  grep -A25 "IN SYSTEM PROCESS" logcat.txt | cut -c1-220 | head -40
  grep -A22 "Abort message\|>>> system_server" logcat.txt | cut -c1-220 | head -40
fi
# Which step each test had reached.
for t in .e2e/results/*/trace.md; do echo "== $t"; grep -vE "^\s*$" "$t" | tail -12 | cut -c1-220; done
exit "$rc"
