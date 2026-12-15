# Buds — Status & Roadmap

Living status doc. The [README](../README.md) covers setup; this covers *where
the project is, what's verified, what's next, and what to worry about*.
The phased execution plan (P0–P3) is tracked in the GitHub issue tracker
(see issue #18); this file summarizes it.

> December 2026: the product direction and next stages are in
> [product-plan.md](product-plan.md); how releases ship is in
> [releases.md](releases.md). The status table below is older.

## Where it stands (September 2026)

| Milestone | State | Notes |
|---|---|---|
| M0 — Walking skeleton | ✅ done | Expo SDK 56, MapLibre + OpenFreeMap, anon auth, create/join by code, presence member list |
| M1 — Live shared map | ✅ done | Location pipeline (jitter filter + adaptive throttle), animated markers + presence states, `last_seen` recovery, reconnect handling |
| M2 — Destinations, routes, ETA | ✅ done | Long-press destinations, ORS→OSRM→straight-line routing chain, route polylines, ETA cards, self-reported arrival, converge ranking, Navigate deep-link |
| M3 — Mode framework | ✅ done | All five modes (solo/converge/multitrack/leader/formation) as pure strategies; alert engine + toasts; host tools, QR invite, deep-link join |
| M4 — Background & host tooling | 🟡 code-complete | Host controls, QR/deep-link, pause-sharing, separation/breakaway alerts, **background location task lane, OEM battery-exemption prompt, local notifications** all implemented. The background/notification paths are written + unit-tested where pure, but **not yet verified on a device** |
| M5 — Resilience & release | 🟡 started | **Expiry-countdown UI + host extend done.** Remaining: GPS tuning with real traces, on-device E2E drills, signed APK |
| P0 — Stability hardening | ✅ done (desktop) | Migration `0007` + client fixes: publisher lane refresh, arrival server-confirm retry, store/exit hygiene, deep-link + realtime/routing guards, capacity lock, host auto-promote, typed validation errors. Verified via tsc/lint/unit/SQL smoke; device drill still pending |
| P1a — Location reliability + E2E + offline | ✅ done (desktop) | `killServiceOnDestroy: false`, provider-culling off (`distanceInterval: 0`), services-off gate, last-known first fix, `testID`s + Maestro flows (`docs/e2e.md`), offline trip packs, Atlas runbook (`docs/bundle.md`). Runtime behavior needs a device; Sentry errors-only decided for the field phase, integrates with the first dev build (`docs/observability.md`) |
| SDK 57 upgrade | ✅ done (device-verified) | Expo 57 / RN 0.86 / Reanimated 4.5, doctor 21/21, full regression on emulator: launch, map, drag sheet, destination + route, member sheet. Two upgrade incidents fixed: ERESOLVE (stale lockfile) and a global-`Symbol` shadowing crash + Worklets 0.10 remote-function strictness (both now guarded). Native icon pass (`AppSymbol`) verified rendering |
| Uber design pass | ✅ done (device-verified) | Inter type system (no bare fontWeight), ink/white duet, 999px pills, 16px cards, flat settings, fixed-width member cards, native ConfirmSheet replacing Alert.alert confirms. Verified on emulator across home/create/map/sheet/settings/invite |

## Current phase plan (P0–P3)

- **P0 — Stability hardening (this change):** all desktop-verifiable fixes.
  Local Docker (`npx supabase start` + `db reset` + smoke) is the source of
  truth until the hosted project exists; no device needed.
- **P1 — Prove it works (needs device):** hosted Supabase (#1) → first dev
  build (#2) → keepalive secrets (#3) → two-phone drill (#5) → GPS tuning
  (#6) → background/battery/notifications verification (#13/#14/#4) →
  signed tester APK (#7).
- **P2 — Make it feel real (after drill):** member detail/focus sheet (#16)
  — built blind, pending device review — Break/Help/SOS map actions,
  first-30-seconds polish (skeletons, empty states, honest errors, a11y —
  first pass built blind), Expo SDK 57 upgrade, solo/multitrack moved to
  experimental/secondary placement (kept in code).
- **P3 — Grow/harden (after weekly tester use):** quota alerting (#8), route
  proxy/cache (#9), channel integration test (#17), web spectator link,
  retention purge, host-transfer UI, iOS decision (#10).

Product direction: convoy coordination (converge/leader/formation) is the
wedge; solo/multitrack stay as experimental candidates until validated.
Sept 2026 market scan: the convoy niche is crowded (dots + codes are table
stakes) — the wedge is coordination intelligence (the modes engine) plus
verifiable privacy, not feature parity. Niche-parity items stay backlogged
(#11); privacy evolution has its own track (#44).
UI follows the Uber/Google Maps/Life360 grammar (dark map, 3-detent sheet,
trip progress, check-in) — see `docs/design.md`. Backlog (#11) stays
deferred.

## What's verified

- **Backend**: all 9 migrations apply cleanly on a local Supabase stack; the
  full RPC lifecycle is exercised by [supabase/tests/smoke.sql](../supabase/tests/smoke.sql)
  (create → join → full/locked/kicked/rejoin rejections → validation errors →
  destinations → arrival → mode switch → end → host-transfer → expiry-unswept),
  and `broadcast_changes` triggers are confirmed to write
  into `realtime.messages`.
- **Client logic**: 177 jest unit tests (`npm test`) over geo math, the send
  throttle, jitter/teleport filter, alert engine (priming/sustain/re-arm),
  arrival detector (incl. retry/re-arm), the routing fallback chain (incl.
  malformed-payload fallthrough), every mode strategy, the
  expiry countdown, the tick codec, and the notification dedup gate.
- **Static**: `tsc --noEmit` and `expo lint` clean; enforced on every push by
  [CI](../.github/workflows/ci.yml), which now also spins up the Supabase local
  stack and runs the SQL smoke test (`db` job) in the cloud.
- **NOT yet verified**: anything requiring a phone — background tracking, real
  GPS behavior, a two-device live session, battery drain, OS notifications.
  The background lane is structured to reuse the unit-tested publisher, but its
  cold-start/headless behavior must be confirmed on a device.
- **Emulator-verified (Sept 2026, first runtime):** home→create→room, channel +
  presence, GPS marker + auto-camera, `last_seen` lane, destination + OSRM
  route + ETA, member sheet + follow camera, settings, invite QR — all against
  the local backend. Open from that pass: MapLibre line-layer geometry warning,
  marker-tap confirmation, movement/arrival (emulator GPS is static).

## Architecture in one screen

```
GPS fix → jitter filter → adaptive throttle (2.5s drive / 4s walk / 20s idle)
       → broadcast 'loc' on the room channel → peers' zustand stores → markers
Control changes (destination, kick, mode) → SECURITY DEFINER RPC → Postgres
       → broadcast_changes() trigger → all clients converge on DB truth
Routes: ORS (optional key) → OSRM demo → straight-line; refetched on staleness
       or >120m route deviation. ETAs are display-only; turn-by-turn hands off
       to Google/Apple Maps.
```

- Location ticks are **never written to the DB** — pure client-to-client
  broadcast. Postgres holds rooms/members/destinations + one low-frequency
  `last_seen` snapshot for late-join recovery.
- Every per-viewer insight/alert is a **pure function over a snapshot**
  (`src/modes/`), so the room screen never branches on mode and adding a mode
  is one file + a registry entry.
- Alerts that concern one person (separation, breakaway) are computed
  viewer-locally and never broadcast, so 8 clients can't all fire the same
  notification.

## Backend structure (decision: one repo until a trigger fires)

The backend is 100% Supabase (Postgres + `SECURITY DEFINER` RPC + realtime +
anon auth) with zero custom server code. `supabase/` (migrations, `smoke.sql`,
checked-in generated types in `src/types/supabase.ts` + CI drift check) **is**
the backend repo in miniature — versioned, tested, deployable per environment
via `db push`. A second consumer (P3 web spectator) does NOT trigger a split:
one Supabase project serves mobile + web + admin through RLS, with the
generated types as the shared contract.

Split into a separate repo/service only when the backend becomes independently
deployable runtime, i.e.:
- always-on workers / queues outgrow Edge Functions + pg_cron/pgmq,
- a self-hosted engine with SLAs (e.g. routing if #9 outgrows ORS/OSRM-demo),
- custom realtime (closer than it looked: recipients are billed — a 5-car
  convoy is ~36k msgs/h vs 2M free/mo; see `docs/architecture-review.md`),
- logic that needs libraries SQL can't express, or a workload Postgres can't shape,
- a second human working the backend full-time.
Long-running jobs, fan-out, webhooks, Redis-style caching, and observability
all start in-repo (functions/cron/managed add-ons). Rehearsal for independence:
add a staging project at P3 and promote staging → prod.

## Performance budget (verified Sept 2026, static + local DB)

- **Render loop:** the data snapshot excludes the clock, so insights/alerts/
  routes recompute on data change only — the 5s tick drives presence labels,
  alert sustain timing, and staleness checks (cheap early-outs). Memoized
  leaves (`InsightsPanel`, `RoomDetails`, `RouteLines`, `DestinationMarkers`)
  skip presence ticks; the sheet gesture is memoized so re-renders can't
  cancel an active drag.
- **No turf on hot paths:** deviation + route-overlap use local
  equirectangular math (`lib/geo.distToPolylineM`, sub-percent error at city
  scale); the 3 direct turf deps are removed (MapLibre keeps its own subset).
- **Payloads:** location tick ~121 B, presence ~83 B. Worst case 10 travelers
  × ~0.4 msg/s ≈ 4 msg/s sent, but Supabase bills each recipient too:
  ~40 counted msg/s (~144k/h) — the free 2M/month is ~14 such hours.
  Budget + mitigations in `docs/architecture-review.md`.
  Ticks stay broadcast-only (never DB writes) by design.
- **DB:** EXPLAIN-verified index usage on join lookup, capacity count,
  snapshot aggregation, and `last_seen` point updates — all index scans at
  this scale. No backend perf work outstanding.
- **Still needs a device:** GPS accuracy-vs-battery tuning, frame-rate
  validation of the sheet drag + marker layers on low-end Android,
  production bundle size, background-timer behavior.

## Setup blockers (must happen before any real use)

1. **Hosted Supabase project** — create it, enable anonymous sign-ins,
   `supabase link` + `db push`, fill `.env`. (issue: backend setup)
2. **Android toolchain** — install Android Studio, then `npx expo run:android`
   on a connected device. The app uses native modules, so **Expo Go won't
   work**. (issue: device setup)
3. **Keepalive secrets** — add `SUPABASE_URL` / `SUPABASE_ANON_KEY` repo
   secrets so the free project doesn't pause after 7 idle days. (issue: ops)

## Known issues & concerns

- **Android OEM background killers** — the #1 real-world risk; mitigations
  (foreground service, exemption prompt, HTTPS fallback lane, honest staleness
  UI) are now built but not yet verified on hardware (issues #13/#14).
- **Background lane needs on-device verification** — the headless task,
  foreground-service start/stop, self-teardown on `room_ended`, and OS
  notifications are implemented and unit-tested where pure, but their runtime
  behavior (especially cold-process relaunch and OEM battery handling) can only
  be confirmed on a real device.
- **Supabase free pause** — keepalive cron now skips gracefully (green) until
  the repo secrets are set; add `SUPABASE_URL` / `SUPABASE_ANON_KEY` when the
  hosted project exists (issue #3).
- **Local-first until then** — all P0 fixes verify against the local Docker
  stack (`npx supabase start` + `db reset` + smoke); the hosted project is only
  needed for the two-phone drill.
- **OSRM demo server** has no SLA and a ~1 req/s courtesy limit; fine for 2–8
  users but a free ORS key (`EXPO_PUBLIC_ORS_API_KEY`) is recommended.
- **Realtime quota** — math says 2–8 users sit far under the free 2M
  msgs/month, but there's no usage alerting yet.
- **iOS** — only local dev builds on a free Apple ID (7-day re-sign);
  TestFlight needs the $99 paid account. Android-first by design.

## Deferred to backlog (intentionally cut from v1)

Session playback, host transfer, voice rooms, AI insights, geofenced events,
activity detection, web spectator client, in-app geocoding search, FCM push.
Each is a documented scale-seam, not a rewrite — see the issue tracker.
