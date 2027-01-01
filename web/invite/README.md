# Invite page (buds-join.vercel.app)

What an invite link opens: `https://buds-join.vercel.app/join/CODE`.

- `api/join.js` renders the page on the server so WhatsApp's link preview
  names the trip ("Chris is heading to Juhu Beach"). Room details come from
  the public `invite-preview` Supabase function (`supabase/functions/`),
  which returns only the room name, mode, destination label, host's first
  name and head count. No keys live here.
- "Open in Buds" is an Android intent to `buds://join/CODE`. From 0.3.0
  the https link opens the app directly (Android App Links), as long as
  `.well-known/assetlinks.json` lists the app's signing certificate (EAS
  keystore; add the Play signing one when Buds is on Play).
- "Get Buds for Android" goes to the newest preview build's install page.
  **After each new APK, run `node scripts/site-apk.mjs`** at the repo root
  (it writes the newest build into `lib/apk.js`) and merge the change.

## Home page

`index.html` is static, with its images and fonts in `site/`. Colors and type
are the app's (`src/constants/theme.ts`). Its buttons go to `/get`
(`api/get.js`), which always redirects to the link in `lib/apk.js`. Preview:
`python -m http.server 4179 --directory web/invite`.

## Watch page (web viewer)

`https://buds-join.vercel.app/watch/CODE` lets someone without the app watch
a room live in a browser, once the host turns on "Watch in a browser"
(room settings or the invite screen). See `docs/next-features.md` §3.

- `api/watch.js` serves the page shell; `watch/app.js` signs in
  anonymously, calls `join_room(code, name, 'viewer')` and listens on the
  room's private channel like the app. Server rules (migration 0017):
  viewers can't send, don't count as buds, max 10, dropped when the trip
  ends or watching is turned off.
- The Supabase publishable key (`sb_publishable_…`, public by design; the
  app ships it) comes from the Vercel env var
  `BUDS_SUPABASE_PUBLISHABLE_KEY`. Without it the page says it isn't set up.
- `watch/style-{dark,light}.json` are the app's map styles. After changing
  `src/services/map/basemap.ts`, run `node scripts/web-map-styles.mjs`.
- The invite page shows "Watch in browser" when the room allows it
  (`webView` from the `invite-preview` function).

## Testing the trip page

With Docker running, from the repo root:

```bash
npx supabase start
SUPABASE_ANON_KEY=$(npx supabase status -o json | jq -r .ANON_KEY) npm run test:web
```

It runs `watch/app.js` against the local stack in about 30 seconds. Local
sign-ups are limited to 30 an hour, so a second run in a row may need
`docker restart supabase_auth_buds`.

`npm run test:phones` opens the same pages in a real engine, after
`npx playwright install chromium webkit`: as an Android phone, or with
`PHONE=iphone` in Safari's engine. CI runs both. `PICTURES=1` prints a
screenshot of each step into the log.

## Publishing

Automatic: merging a change in this folder to `main` publishes it. Vercel
(project `buds-join`) builds with Root Directory `web/invite`, and
`ignoreCommand` in `vercel.json` skips other branches and merges that don't
touch the site. Keep that Root Directory: without it Vercel builds the repo
root, which has no site, and production becomes a 404.
