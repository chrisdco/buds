# Buds — Product plan (December 2026)

A fresh plan written against the app as it is today. It replaces the
early guesses in `ROADMAP.md`'s product notes and keeps what held up.

## What Buds is now

Short-lived rooms for getting a group to the same place, or keeping them
together on the way:

- **Five create flows:** Meet up, Convoy, Stay together, Own way, Share live.
- **In the room:** live map, routes and ETAs, arrival, drift and gap
  alerts, SOS, host tools, expiry.
- **Around the rooms:** trips history, per-bud pages, planned trips,
  offline packs.
- **Privacy:** no accounts (anonymous auth), position retention limits,
  "delete my data".
- **Platform:** Android only, invites by code, QR or a `buds://` link.

What makes it different from Life360, Find My and Google Maps: those share
where people **are**, always. Buds coordinates a **trip** and then
forgets. People who would never put their family on a permanent tracker
will share for one evening. That position is the one to grow.

## How apps like this spread

| App | How it spread | What Buds takes from it |
|---|---|---|
| Partiful | Every invite is a web page anyone can open from a group chat, RSVP without an account. Each guest sees how it works and hosts their own | The invite is the product. It must work for someone without the app |
| Glympse, AllTrails Live Share, Polarsteps | Time-limited link, opens in any browser, no login | A web viewer for a room |
| Zenly | Contacts already on the app shown on day one; screenshots got a share shortcut and a watermark; invites unlocked extras | Show who you already know; make the after-trip moment shareable; brand what gets shared |
| Life360 | Most members come from word of mouth inside a family circle; daily habit (arrivals, driving) drives 70% first-month retention in the US; new reasons to be in the circle (pets) | A reason to open Buds between big trips, without becoming a tracker |
| Find My | Arrival/departure alerts the sharer approves; free and built in | One-time "tell me when they get there", with consent |

Sources: [Partiful growth (NoGood)](https://nogood.io/blog/partiful-marketing-strategy/),
[Glympse listing](https://apps.apple.com/us/app/-/id330316698),
[AllTrails Live Share](https://support.alltrails.com/hc/en-us/articles/37212858771348-How-to-use-Live-Share),
[Zenly product analysis](https://www.slideshare.net/MaximeBraud/how-zenly-nailed-it-product-analysis),
[Zenly at 35M MAU (TechCrunch)](https://techcrunch.com/2022/04/22/how-zenly-made-social-maps-cool-again-and-whats-next/),
[Life360 Q3 2026](https://investors.life360.com/news-releases/news-release-details/life360-reports-q3-2026-results),
[Life360 vs Find My](https://northlabapps.com/blog/life360-vs-find-my/).
Several are secondary analyses; treat the numbers as rough.

### The Buds loop

```
host creates a room → shares a link in WhatsApp → friends open it
  → (without the app) see the map in a browser → install to share back
  → trip ends → recap + "add as bud" → next time they host
```

Every trip invites people who don't have Buds yet. Today that loop breaks
at the second step.

## The biggest gap: invites dead-end for new people

The invite shares `buds://join/CODE`. WhatsApp and SMS don't make custom
schemes tappable, and for someone without Buds the link does nothing. They
see a code and have to find the app themselves. Nearly every new user
would arrive that way, so this is fix number one.

**Fix: an https invite link with a web page.**

- `https://<domain>/j/CODE` (domain to pick; a Vercel or EAS Hosting site).
- **App installed:** Android App Links (`autoVerify` + `assetlinks.json`)
  open the room directly. Native change → 0.3.0.
- **No app:** a light page shows the room name, the host, where it's
  going, and who's there. The big button is "Get Buds" (Play link with
  the code in the install referrer, so the app joins after install).
- **Link preview:** Open Graph tags give WhatsApp a card: "Chris is
  heading to Juhu Beach · 3 buds · join". A static image first; a map
  image later.
- **Privacy:** the page never shows live positions without the app (see
  the web viewer below). The code is the access, as today.

Measure it: links opened, opened → installed, installed → joined.

### Progress (8 December 2026)

- Done (OTA): https invite links (`buds-join.vercel.app/join/CODE`), the
  invite page with a WhatsApp preview (`web/invite`), the public
  `invite-preview` function, "Send on WhatsApp" first on the invite sheet,
  share text that leads with the place, the invite opening right after
  create, Convoy setting its place at create, "Convoy" everywhere for the
  leader mode, and "Host" on the rejoin card.
- In the 0.3.0 APK: App Links (`intentFilters` in `app.json`, `/join/` only),
  so the https link opens the app without the page. Android checks them
  against `web/invite/.well-known/assetlinks.json` when the app installs, so
  that file (with the EAS signing certificate's SHA-256) must be live before
  testers install 0.3.0. Play signing adds a second fingerprint later.
- Moved: install-referrer join only works for Play installs. Until Buds is
  on Play, the page tells new people to install and then tap the link again.

## Plan by stage

Each item is marked **OTA** (ships on merge) or **native** (batched into
the next APK, see `docs/releases.md`).

### Stage 1 — Make every invite land (next)

1. **https invite links and landing page** (above). Native for App Links;
   the page and share text are not.
2. **Invite right after create.** Open the invite sheet when the room is
   made, with "Send on WhatsApp" as the main button. **OTA** (E2E flows
   need updating).
3. **Better share text.** Lead with the place and time, not the code:
   "Meet at Juhu Beach, 7 pm. Track each other on the way: <link>". **OTA**
4. **Install referrer join.** After installing from the landing page,
   Buds opens straight into the room. **Native**
5. **Fix what testers will notice first:** mode labels that differ
   between the sheet and the flows, "Traveler" shown for the host, and
   Convoy reopening the pin step. **OTA**

### Stage 2 — Worth coming back to (habit without tracking)

6. **"Share until I get home".** Share live that stops on arrival at a
   saved place. It's the most common real use (late night, cab ride) and
   the easiest way to bring a new person in. **OTA**
7. **Saved places:** Home, Work, plus a few favourites. They're used by
   item 6, Meet up chips and planned trips, and stored on the device only.
   **OTA**
8. **"Tell me when they arrive".** One-time arrival alert a bud asks for
   and the sharer approves (the Find My model, ephemeral). **OTA** (uses
   the existing notification path).
9. **Trip recap card.** At the end: map with routes, who came, time taken.
   One tap shares it as an image with a small Buds mark. This is the
   Zenly screenshot loop, made for groups. **OTA** (view-shot may need a
   native module; check first).
10. **Go again.** Past trip → same people, same place, prefilled. **OTA**
11. **Add as bud after a trip,** and invite buds straight from the list:
    a push to their device via the room's anonymous id, no contacts
    needed. Needs a small server table. **OTA + migration**

### Stage 3 — Reach the whole group

Designs for the web viewer (12) and the ongoing notification (15) are in
`docs/next-features.md`.

12. **Web viewer.** Someone who can't or won't install (iPhone users
    today) watches the room in a browser. Read-only, time-limited and
    revocable by the host, and they don't share their own location. This
    is the Glympse pattern. It also stands in for iOS until there is one.
    Supabase realtime over the anon key with a viewer-scoped token; a
    proper design is needed for privacy. **Server + web**
13. **iOS.** Mixed groups are the norm. Without iOS, every group with
    one iPhone needs the web viewer. Decide after the drill (#10).
    **Native**
14. **Paste or share from Google Maps.** Android share target: share a
    place from Maps to Buds and it starts a Meet up there. Also accept
    a pasted Maps link in search. Share target is **native**; paste is
    **OTA**.
15. **Ongoing notification with ETA** ("Asha 4 min · Rohan 12 min"), and
    a home-screen widget for the active room. **Native**

### Stage 4 — Bigger groups and events (after weekly use is real)

Event rooms (16), regroup pins (17) and quick help (18) are designed in
`docs/next-features.md`, and come before the web viewer in its build order.

16. **Event rooms:** longer life, a schedule of stops (a road trip day,
    a wedding with venues), co-hosts. Builds on planned trips.
17. **Regroup pins:** the leader drops "Pull over at…" mid-route; everyone
    gets the stop and the ETA to it.
18. **Help without SOS:** "Flat tyre", "Need fuel", "Lost the group" as
    quick statuses with the nearest bud's ETA.
19. **Contacts discovery, privacy-first:** optional and hashed, showing
    "3 of your contacts use Buds". Only if the anonymous model allows it
    without accounts; otherwise skip.

## Convenience details to apply everywhere

- One-thumb flows: the main action is in the sticky footer, and nothing
  needed sits behind "More options".
- Remember the last settings for each mode.
- Haptics on arrival and on alerts, and "Navigate" hands off to Google
  Maps with the destination.
- Speak the place, not the code ("Juhu Beach room"). Codes are a fallback.
- Every empty state says the next step ("Nobody here yet. Invite").
- Battery honesty: show "high accuracy while moving, low when parked",
  and stop sharing on its own when the trip ends.

## What we won't do

- Always-on family tracking. That's Life360's game and against the
  privacy position.
- Ads or selling location data, ever.
- Gamified invites (points for contacts, Zenly's Pops). They spread fast
  and burn trust, and Zenly was criticised for it with teens.
- Paid tiers before weekly use is proven.

## How we'll know it works

Counted as EAS Observe events: counts only, no ids or locations.

| Question | Measure |
|---|---|
| Do invites land? | invite links opened → installs → joins, per room |
| Is the loop real? | share of guests who host a room within 30 days |
| Is there a habit? | rooms per active user per week, Share-live-home use |
| Does it work? | rooms where everyone arrived, alert false-alarm rate (testers) |
| Is it stable? | Sentry crash-free sessions, Observe cold start |

## Release order

| Release | Contents | Ships as |
|---|---|---|
| Now → OTA stream | Items 2, 3, 5, then 6–10 as they land | OTA per merge (deploy workflow) |
| 0.3.0 APK | Expo SDK 58 (React Native 0.88), items 1 and 4 (App Links, install referrer), 14 share target, 15 ongoing notification, plus any other native work then waiting | One APK, when the UI is signed off |
| 0.4.0 APK (next native build) | The invite-link fix (`plugins/with-one-link-target.js`, merged), push for SOS and invites when Buds is closed (needs the user's Firebase project), and trip reminders on the minute (`SCHEDULE_EXACT_ALARM`, merged; Android 14+ also needs the user's OK, which Buds asks for with the first reminder) | One APK, after a real trip on 0.3.0 |
| Play internal (production) | 0.3.x after the two-phone drill passes | AAB, by hand |
| Later | Web viewer (12), iOS decision (13), Stage 4 | Per item |
