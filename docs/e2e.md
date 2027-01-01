# Testing: what runs where

Most checks need no device and run on every PR in a few minutes. The
device suite (e2e) runs only before an APK.

| When | What | Catches |
|---|---|---|
| Every PR (CI `check`, ~4 min) | Typecheck, lint, unit tests | Logic: arrival, sheet actions, snapping, routing, categories... |
| | Component tests (`*.test.tsx`, React Native Testing Library) | A screen renders and reacts: chips, recents, the arrival card |
| | Boot test (`src/app/__tests__/boot.test.tsx`) | Every route module imports; the app starts to Home; tabs; Home -> create -> room screen |
| | `expo-doctor` (SDK version check skipped) | Config, plugin and native-module setup problems |
| | Bundle check (`expo export --platform android`) | JS that won't bundle, i.e. a broken OTA |
| PRs touching `supabase/` (CI `db`) | Migrations, SQL smoke test, types drift | Schema and RPC breakage |
| PRs touching `web/` or the migrations (CI `web`) | `web/tests/guest.mjs`: a browser guest joins, shares, stops, loses connection, is removed. The page's own code and a real local server; the map and the location are stand-ins, so not how it looks | The browser page sharing when it shouldn't, or not when it should |
| | The same pages in Chrome's and Safari's engines, set up as a Pixel and an iPhone (CI `phones`, `web/tests/phones.mjs`): two tabs, lost signal, location refused, reload, leaving | What only a real engine does. Not a phone: no GPS, no lock screen |
| **Before an APK** | The checklist below | Native crashes, real flows on a device |

Component tests render with Jest stand-ins for native modules
(`jest.setup.js`: MapLibre, Reanimated's worklets, AsyncStorage), so they
say nothing about what the map draws, gestures, or native crashes. That's
the device suite's job.

## Before an APK

1. `npx expo install --check`: bring Expo packages to the SDK's expected
   versions (native changes belong in the APK batch, not an OTA).
2. The device suite, in CI: add the `e2e` label to the PR (or Actions ->
   E2E -> Run workflow).
3. After uploading to Play's internal testing track: the pre-launch
   report (Play Console -> Testing -> Pre-launch report). Google runs the
   build on real phones and reports crashes with screenshots.
4. Device checks the suite can't do: two-person live sync, screen-off
   sharing, notifications, how things look.

# The device suite

TypeScript tests with the [e2e](https://e2e.com) package (Expo documents it),
driving the real app through its `testID`s. Exact steps only, so no model or
key. It replaced the Maestro flows in Dec 2026 (they're in git history).
Config is `e2e.config.ts`; shared steps are in `e2e/helpers.ts`.

| Test | Covers |
|---|---|
| `event.e2e.ts` | Event room: first stop required, plan pill, itinerary, add and drive a car, end from settings |
| `guest.e2e.ts` | A friend sharing from a browser (`web/tests/friend.mjs` runs the page's own code), seen in the app: live, paused behind a lock, stopped, gone |
| `room.e2e.ts` | Meet up: create, destination search, adjust-pin cancel, member focus, road route and Navigate, arrival, end trip |
| `drive/drive.e2e.ts` | Two people driving real roads: a scripted friend (`drive/bud.ts`) starts the trip and both move. Cars, ride along, SOS, no signal, replay. Only when asked for |
| `tabs.e2e.ts` | Home / Trips / Profile tabs, a trip preset |

Each test starts from Home with a fixed mock location (Mumbai).

## CI (GitHub Actions)

`.github/workflows/e2e.yml` runs on demand only: add the `e2e` label to a
PR, or Actions -> E2E -> Run workflow. It's free (public repo) and needs no
secrets, and nothing on your machine (no Docker):

1. Starts the Supabase local stack (auth, REST, realtime) on the runner.
2. Builds a release APK for x86_64 with `BUDS_E2E=1`. `app.config.js` then
   turns OTA updates off (the APK runs exactly this PR's JS) and allows
   cleartext HTTP so the emulator can reach `http://10.0.2.2:54331`. It's
   minified like the real release, so R8 stripping something shows up.
3. Boots a Pixel 6 emulator (API 34) and runs `scripts/ci-e2e.sh`.
4. Uploads each test's trace and logcat as the `e2e-results` artifact.

**The drive** runs on its own: Actions -> E2E -> Run workflow, with
`e2e/drive` in the box. Each step's result is a note on the run's page.
Pictures of every step, a 30 second video of riding along and the frame
counts are in the `e2e-results` download, under `drive-results`. The
emulator has no real graphics chip, so its smoothness is a warning sign at
most, and battery still needs a real phone.

It isn't a required check, so auto-merge doesn't wait for it.

## Local run

CI is the supported path. On a Windows host the package's device daemon is
unreliable (permission grants and runs time out); its docs recommend WSL.

1. Backend: `npx supabase start` (needs Docker; `.env` points at the LAN IP).
2. Emulator: boot the `buds_pixel` AVD (or any API 35+ image).
3. `npm run android:emu-release`: a release build for x86_64 only, much
   faster than all four ABIs.
4. Grant location with `adb shell pm grant`, then `npm run test:e2e`.

## Known limits

- Map long-presses use percent-of-screen points: re-check per device.
- CI uses the `google_atd` emulator image (no launcher, no on-screen
  keyboard): its screenshots can come out black, so read the trace and
  `logcat.txt` instead.
- Not covered, still manual: two-person live sync, real road search results
  (Mapbox/Photon results vary), background/screen-off sharing,
  notifications, and how things look.
