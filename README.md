<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/media/wordmark-dark.svg">
    <img src="docs/media/wordmark-light.svg" width="200" alt="Buds">
  </picture>
</h1>

<p align="center">
  See your group on one map until everyone arrives.<br>
  <a href="https://buds-join.vercel.app">Website</a> ·
  <a href="docs/design.md">Design</a> ·
  <a href="docs/refs/mockups">Mockups</a> ·
  <a href="docs/ROADMAP.md">Roadmap</a>
</p>

<p align="center">
  <img src="docs/media/screens.webp" alt="Four Buds screens: a wedding-day trip with everyone on the map, Home, an invite with a QR code, and a finished trip's recap">
</p>

Live maps for small groups. Create a room, share the link or its 6-character
code, and see your buds move on a shared map in real time: meet up at one
place, drive as a convoy, or stay together. No accounts.

Built for ~2–10 people per room on an entirely free stack:

| Piece | Tech | Cost |
|---|---|---|
| App | Expo SDK 58 / React Native 0.88 (dev builds, not Expo Go) | free |
| Map | MapLibre React Native + [OpenFreeMap](https://openfreemap.org) tiles | free, no API key |
| Realtime + DB + auth | Supabase free tier (Broadcast/Presence + Postgres + anonymous auth) | free |
| Routing (M2+) | OpenRouteService free key → OSRM demo → straight-line fallback | free |

Location ticks are **never written to the database** — they fan out
client-to-client over a private Supabase Realtime channel per room
(`room:<uuid>`). Postgres holds only rooms/membership/destinations plus a
low-frequency "last seen" snapshot for late joiners.

## One-time setup

### 1. Supabase project

1. Create a project at [supabase.com](https://supabase.com) (free tier).
2. Enable anonymous sign-ins: **Authentication → Sign In / Up → Anonymous**.
3. Apply migrations:

   ```bash
   npx supabase login
   npx supabase link --project-ref <your-project-ref>
   npx supabase db push
   ```

4. Copy `.env.example` to `.env` and fill in the URL + anon key from
   **Project Settings → API**.

### 1b. Local-first alternative (no hosted project yet)

For on-device testing you don't need hosted Supabase: the phone can talk to
the Docker stack on this laptop as long as both are on the same Wi-Fi.

```bash
npx supabase start          # local stack (ports remapped to 5433x, see config.toml)
npx supabase db reset       # applies migrations 0001..0010 fresh
```

Then point `.env` at this laptop's LAN IP (not `localhost` — that means the
phone itself):

```bash
EXPO_PUBLIC_SUPABASE_URL=http://<laptop-lan-ip>:54331
EXPO_PUBLIC_SUPABASE_ANON_KEY=<key printed by `supabase start`>
```

`EXPO_PUBLIC_*` values bake into the JS bundle, so restart `npx expo start`
after editing — no native rebuild needed. If the phone can't connect, check
Windows Firewall for the Docker backend ports. Move to hosted later with the
same `db push` flow above; nothing in the app changes except `.env`.

### 2. Keepalive (important!)

Free Supabase projects **pause after 7 idle days** and must be revived by hand
in the dashboard. If you push this repo to GitHub, add two Actions secrets so
[.github/workflows/keepalive.yml](.github/workflows/keepalive.yml) pings the
project twice a week: `SUPABASE_URL` and `SUPABASE_ANON_KEY`.

### 3. Android dev build

Background location and MapLibre are native modules → **the app does not run in
Expo Go**. You need a development build.

Machine setup (already done on the main dev machine — skip if present):
- [x] Android Studio (via `winget install -e --id Google.AndroidStudio`)
- [x] SDK packages headless: `platform-tools`, `platforms;android-35`,
  `build-tools;35.0.0` + accepted licenses
  (`%LOCALAPPDATA%\Android\Sdk`, `ANDROID_HOME` set persistently)
- [x] JDK 17 for Gradle (Temurin via winget; Studio's bundled JBR is v25 and
  Gradle can't run on it). `JAVA_HOME` points at the Temurin 17 home.

On test day (physical device preferred for GPS):

```bash
npx expo run:android        # builds + installs on the connected device/emulator
```

Enable USB debugging on the phone first, and keep laptop + phone on the same
Wi-Fi so the dev build reaches both Metro and the local Supabase URL in `.env`.
`EXPO_PUBLIC_*` changes only need an `expo start` restart; native code
changes need a rebuild.

Local builds are free and unlimited (no EAS quota). For a shareable APK for
testers:

```bash
cd android && .\gradlew assembleRelease
# -> android/app/build/outputs/apk/release/app-release.apk, sideload to phones
```

### EAS builds and over-the-air updates

The phone APK comes from EAS (`eas.json`, `preview` profile). Its Supabase
URL and anon key are EAS environment variables (`preview` environment), not
`.env`, which never leaves this machine.

```bash
eas build --profile preview --platform android   # new APK (native changes)
npm run update:preview -- --message "what changed"  # OTA to installed APKs
```

An update reaches a build only when their runtime versions match
(`runtimeVersion.policy: appVersion`, i.e. app.json `version`). JS, styles and
images ship over the air. A new native library, permission, plugin or the app
icon needs a new build: bump `version` first so older APKs don't get JS they
can't run. Installed apps fetch the update on launch
and apply it on the next launch.

iOS: works via `npx expo run:ios` from a Mac (free Apple ID = 7-day re-signed
dev builds). TestFlight needs a paid Apple Developer account.

## Daily development

```bash
npm start            # Metro for an already-installed dev build
npm run lint
npx tsc --noEmit     # typecheck
```

## How it works

```
GPS fix → jitter filter → adaptive throttle (2.5s driving / 4s walking / 20s parked)
       → broadcast 'loc' on room channel → peers' stores → markers update
Control changes (destination, kick, mode) → SECURITY DEFINER RPC → Postgres
       → trigger broadcast_changes() → all clients converge on DB truth
```

- `src/services/realtime/` — `roomChannel` (lifecycle + public API), `roomDispatch`
  (inbound validation + store writes), `transport` + `supabaseTransport` (the backend seam)
- `src/features/room/session/roomSession.ts` — alerts, route reconcile, arrival
  (runs for the whole room stack, started by the room layout)
- `src/services/location/pipeline.ts` — the GPS → filter → throttle → publish loop
- `src/stores/` — zustand stores (plain JS objects, writable from headless code)
- `supabase/migrations/` — schema, RPCs, realtime RLS, triggers, expiry cron

## Daily development (cont.)

```bash
npm test             # 177 unit tests: geo, throttle, jitter filter, alert engine,
                     # arrival detector (incl. retry), routing fallback chain,
                     # mode strategies, expiry countdown, tick codec,
                     # notification dedup, realtime channel (incl. stale-
                     # channel races), transport seam, room-session controller,
                     # adaptive send rate, server-attested SOS, planned trips,
                     # join-error policy
```

Routing goes through the `route` Edge Function (`supabase/functions/route`)
first: provider keys, a shared route cache (`route_cache`) and per-user rate
limits live server-side. Set provider secrets there, not in the app:
`ORS_API_KEY` for OpenRouteService, `OSRM_URL_DRIVE` / `_WALK` / `_CYCLE` for
self-hosted OSRM. If the function fails, the app falls back to its direct
chain (`EXPO_PUBLIC_ORS_API_KEY` if set, then the OSRM demo, then a dashed
straight line). The `routing.proxy` row in `app_config` switches the proxy
off without a release.

Deploy after editing the function:
`npx supabase functions deploy route --project-ref <ref>`.

## Roadmap

- [x] M0/M1 — rooms, codes, live shared map, presence, reconnect recovery
- [x] M2 — destinations, routes + ETA, arrival detection, converge ranking, navigate handoff
- [x] M3 — mode strategy framework: all five modes with insights/alerts/camera policies
- [x] M4 — formation/separation alerts, QR invites + deep link, host tools, pause-sharing, background tracking lane, battery-exemption prompt, local notifications *(background paths pending on-device verification)*
- [x] P0 — stability hardening (migration `0007`): publisher lane refresh, arrival server-confirm retry, capacity lock, host auto-promote, typed validation errors, realtime/routing guards *(desktop-verified via tsc/lint/unit/SQL smoke)*
- [~] M5 — expiry countdown + host extend done; remaining: on-device GPS tuning, signed release APK, real group drive
- CI now runs typecheck + lint + unit tests **and** a full Supabase migration + SQL smoke-test job

## Licence

[PolyForm Noncommercial 1.0.0](LICENSE). Read it, learn from it, change it and share it, as long as it is not commercial. For anything commercial, [ask first](https://github.com/chrisdco/buds/issues).

The Buds name, wordmark and icon are not covered: a version of your own needs its own name and look. Work by others keeps its own licence, listed in [NOTICE](NOTICE.md).
