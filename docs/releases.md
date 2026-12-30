# Buds — Releases

How code gets from `main` to phones. Decided December 2026.

## Channels and builds

| Profile | What | Channel | Who |
|---|---|---|---|
| `preview` | Internal APK (arm64) | `preview` | Owner and testers |
| `production` | Play AAB, build number auto-increments | `production` | Play internal track, later public |

A build takes OTA updates only for its own runtime. The runtime is the app
`version` in `app.json` (policy `appVersion`). Fingerprints were tried and
differ on Windows checkouts (PR #71).

## What happens on merge

`.eas/workflows/deploy-preview.yml` runs on every push to `main` that
touches the app (src, assets, patches, app/eas config, dependencies):

1. Reads `version` from `app.json`.
2. Looks for a finished (or running) `preview` Android build of that version.
3. Found → publishes an OTA to the `preview` channel. Phones get it on the
   next launch (sometimes the one after).
4. Not found → no OTA, and the run fails with a message. That means the
   version was bumped for native work and the new APK hasn't been built yet.

To build the APK, start the workflow by hand. A manual run builds when no
build matches, and sends the OTA when one does:

```
npx eas-cli workflow:run deploy-preview.yml
```

The manual `npm run update:preview` still works for one-off updates.

## Rules

- JS/asset change → just merge. The workflow ships it.
- Native change (new native module, config plugin, permission, icon,
  `expo-build-properties`, SDK upgrade) → bump `version` in the same PR
  (0.2.0 → 0.3.0). Otherwise an OTA could land JS on a build without the
  native code it needs.
- Keep up with Expo: upgrade to each new SDK soon after its stable
  release, as its own PR (it's native, so it bumps `version` and joins
  the next APK). Falling behind makes every later upgrade bigger and keeps
  new modules out of reach.
- Batch native work. No new APK until the UI is signed off. Then dispatch
  the workflow once.
- Production goes out by hand (`eas build --profile production`, then
  `eas submit`) after the two-phone drill. A production lane in this
  workflow comes later.

## After a new APK

- Point the site's "Get Buds" at it: run `node scripts/site-apk.mjs` and
  merge the change. The site publishes itself (`web/invite/README.md`). EAS
  keeps internal build artifacts for a limited time, so an old link stops
  working.

## One-time setup (owner)

- Link the GitHub repo to the EAS project (expo.dev → project → Project
  settings → GitHub). Without it, pushes don't trigger the workflow.
- `EXPO_PUBLIC_SENTRY_DSN` in the `preview` and `production` EAS
  environments (see `docs/observability.md`). Updates bundle it, so the
  0.2.0 APK starts reporting with the next OTA. No new build needed.
- Push (invites and SOS when Buds is closed). Needs Firebase, which only
  the owner can set up; until then the app builds and runs without push.
  The first two must be done **before** the APK that should have push:
  1. console.firebase.google.com → create a project → add an Android app
     with the package `com.buds.app` → download `google-services.json`
     into the repo folder (gitignored).
  2. `npx eas-cli env:set --name GOOGLE_SERVICES_JSON --type file
     --value ./google-services.json --environment preview --visibility
     sensitive` (and again for `production` when that starts).
  3. Firebase → Project settings → Service accounts → Generate new
     private key. Upload that file at expo.dev → project → Credentials →
     Android → `com.buds.app` → FCM V1 service account key. Then delete it
     from the computer: it can send as Buds.
  4. Deploy the server half, not live as of 30 December 2026: the `push`
     function (`verify_jwt` off), then the `push` row (see migration 0022).
  The server half is migration 0022 and `supabase/functions/push`. It is
  switched on by the `push` row in `app_config`; delete the row to stop
  all pushes at once.
- Trip photos are on in the live project (migration 0023, the
  `photo-cleanup` function, the `photos` row in `app_config`). Delete the
  row to close all albums at once; the files still go on time only while it
  is there.
- Optional: `SENTRY_AUTH_TOKEN` (secret) in the `preview` environment for
  readable stack traces. The update job uploads source maps when it's
  there.
