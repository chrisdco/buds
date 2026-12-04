# Buds — Observability

Two tools, one job each (decided November 2026, revisiting issue #39):

- **Sentry, errors plus light tracing**: crashes and unhandled JS errors,
  with native crash coverage (headless background-task crashes,
  OEM-specific native crashes), plus sampled screen-load, app-start and
  slow/frozen-frame traces. Project `buds` in the `chris-sc` org, next to
  Incline; the free plan's quota is per organization, so both apps share it.
- **EAS Observe, performance**: cold/warm launch, time to first render and
  to interactive, per-route navigation timings, update download times.
  Built into EAS, no extra account. Its JS error reporting is in preview
  and it has no native crash reporting, which is why Sentry stays.

Code: `src/lib/monitoring.ts` (`initMonitoring`, `reportError`,
`withMonitoring`), wired in `src/app/_layout.tsx` (root wrap, Observe
interactive marker, route `ErrorBoundary` with a Try again screen).

## Real limits (checked November 2026)

| Service | Free tier | Our use |
|---|---|---|
| Sentry Developer | 1 seat, about 5,000 errors/month, span quota for tracing, 30-day retention. No card; past quota events drop | Errors, and traces at 10% (production) / 50% (preview). No replay, no screenshots |
| EAS Observe | 100,000 events/month on the free plan | Startup + route metrics only |

## Privacy

- No PII: `sendDefaultPii` off, no screenshots, no view hierarchy.
- Breadcrumbs are limited to navigation, touches, UI clicks and app
  lifecycle. Console logs and network breadcrumbs are dropped (they could
  carry coordinates or room codes).
- Tracing has no HTTP spans and sends no trace headers
  (`tracePropagationTargets: []`): routing and search URLs carry
  coordinates. Navigation spans carry the route name only; the SDK drops
  route params.
- Observe's Expo Router integration filters route params that identify a
  room, a person or a place (`id`, `uid`, `code`, `lat`, `lng`, `label`,
  `name`, `q`).
- Sentry only runs in release builds with a DSN set; dev builds never
  report.

## Setup (the owner does these; secrets never go through Claude)

1. Done: Sentry project `buds` (React Native) in the `chris-sc` org; the
   build plugin in `app.json` names it.
2. Put its DSN in EAS env vars as `EXPO_PUBLIC_SENTRY_DSN` for the
   `preview` and `production` environments (the DSN is public by design,
   like the Supabase anon key).
3. Optional, for readable stack traces: create a Sentry auth token and set
   `SENTRY_AUTH_TOKEN` (secret) in EAS, then remove `SENTRY_DISABLE_AUTO_UPLOAD` from `eas.json`.
4. Build a new APK. Monitoring is native code: OTA updates can't add it to
   an older build (the app version was bumped to 0.2.0 for this).
5. Check: throw a test error in a preview build and confirm it shows up in
   Sentry; open the app a few times and run `eas observe:metrics-summary`.

## Quota discipline

If a crash loop ever threatens the monthly budget, add `beforeSend`
sampling or gate init by channel. Never add a card; paid tiers are off the
table at this scale.

## Out of scope

BugSnag (same job as Sentry), self-hosted Sentry (ops burden), Sentry logs
and session replay (until a debugging session needs them; replay would
record the map and names).
