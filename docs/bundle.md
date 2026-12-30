# Bundle measurement runbook (Expo Atlas)

Measure-only. No code changes ship from this doc; numbers go to
`docs/ROADMAP.md` (Performance budget) when refreshed.

## One-off Atlas pass

```bash
# Production bundle + Atlas data (no publishing, local only)
EXPO_UNSTABLE_ATLAS=true npx expo export --platform android
# opens the interactive treemap from .expo/atlas.jsonl
npx expo-atlas .expo/atlas.jsonl
```

Prefer `expo start --no-dev` + `http://localhost:8081/_expo/atlas` for a
quicker production-mode look without a full export.

## What to look for

- Any single dependency > ~500 KB minified that serves one screen.
- Duplicated modules (two versions of one library — check `package-lock`).
- Our code vs `node_modules` split trending over releases.
- Metro silently transpiling ESM→CJS (Atlas shows transform detail).

## Launch: what was tried (December 2026)

Cold starts of a release build on the emulator, updates blocked, about
seven per build:

- **Expired sign-in** (about an hour after last use): Buds used to renew it
  before showing anything. Without signal it hadn't opened after 25 s; now
  3.5 s, the same as any other start (`sessionStore.init`).
- **Metro `inlineRequires`**: don't. The app crashed on 7 of 7 starts.
- **Sentry `includeWebFeedback: false`**: don't. Sentry's own module then
  fails while loading and the app crashes on start. It only saves about 1%.

When comparing builds: a downloaded update replaces the bundle being tested
from the second start on. Delete `files/.expo-internal` before each start.

## History

- Sept 2026: removed `@turf/{distance,helpers,nearest-point-on-line}` from
  the hot path (local `lib/geo.distToPolylineM`); direct deps dropped.
  Turf remains only as MapLibre's transitive subset — Atlas will confirm
  `nearest-point-on-line` no longer ships.
