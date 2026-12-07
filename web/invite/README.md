# Invite page (buds-join.vercel.app)

What an invite link opens: `https://buds-join.vercel.app/join/CODE`.

- `api/join.js` renders the page on the server so WhatsApp's link preview
  names the trip ("Chris is heading to Juhu Beach"). Room details come from
  the public `invite-preview` Supabase function (`supabase/functions/`),
  which returns only the room name, mode, destination label, host's first
  name and head count. No keys live here.
- "Open in Buds" is an Android intent to `buds://join/CODE`. Once a build
  declares App Links for this host, the https link opens the app directly.
- "Get Buds for Android" goes to the newest preview build's install page.
  **After each new APK, update `APK_URL` in `api/join.js`** (or set
  `BUDS_APK_URL` in the Vercel project) and redeploy.

Deploy (Vercel project `buds-join`, linked from this folder):

```
cd web/invite
npx vercel deploy --prod
```
