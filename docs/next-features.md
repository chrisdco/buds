# Buds — Next features: designs (December 2026)

Designs for the next round, written against the app as it is on
10 December 2026. It picks up Stage 3 and Stage 4 of
`docs/product-plan.md` and makes them concrete enough to build.

**In scope:** quick statuses, regroup pins, web viewer, event rooms, and
the ongoing notification (design only for now).

**Not now:** contacts discovery, invite-loop metrics, measuring search and
route speed. They come back when we're working on getting users in.

Each design says how it ships: **OTA** (merge and it's out), **server**
(a Supabase migration or function, applied before the OTA) or **native**
(waits for an APK; see `docs/releases.md`).

## Build order

| # | Feature | Ships as | Size | Why this order |
|---|---|---|---|---|
| 1 | Quick statuses | server + OTA | S | Small, used on every trip. "Taking a break" feeds regroup (2) |
| 2 | Regroup pins (built: 0018, `modes/stop.ts`) | server + OTA | M | The most intuitive help for Convoy and Stay together. Its "stop" becomes the event itinerary |
| 3 | Web viewer (built: 0017, `web/invite/watch`) | server + web + OTA | M | Includes the person without the app (often the iPhone one). No APK needed |
| 4 | Event rooms (E1–E3 built: 0019–0021, `features/event`) | server + OTA | L | Builds on 2's stops. Expands in steps afterwards |
| 5 | Ongoing notification | native | M | Best built on SDK 58, in the next APK batch with the upgrade |

---

## 1. Quick statuses

SOS is for emergencies: loud, red and rare. Most trouble on a group trip
isn't an emergency: "need fuel", "puncture", "stuck in traffic", "lost
you". Today the only way to say that is to call or leave the app for
WhatsApp, mid-drive. A status is one tap, calm, visible to the whole room,
and it goes away on its own.

### What people actually say

These come from convoy and group-trip habits (radio and walkie-talkie
convoy talk, WhatsApp group-trip messages, ride-hailing driver statuses),
grouped by what the room should do about each:

| Group | Statuses | What the room does |
|---|---|---|
| Car | Need fuel · Puncture · Breakdown | Help: show the nearest bud's ETA, and offer "On my way" |
| Stop | Taking a break · Food stop · Washroom | Wait: the leader may regroup |
| Delay | Stuck in traffic · Running late (10/20/30 min) | Know: ETAs adjust and nobody calls |
| Lost | Lost the group · Waiting here · Can't find parking | Help: share position more often, nearest bud's ETA |
| Me | Low battery · Bad network | Know: explains silence before it worries anyone |

Running late carries minutes because "how late?" is always the next
question. Low battery can set itself (built, 0.3.0: `features/room/lowBattery.ts`):
below 15% and not charging, off until you say yes the first time it asks,
and taken down again on a charger.

### Fitting it in a small space

- **One button.** "Status" sits beside SOS in the room sheet. SOS stays
  where it is, so the two can't be confused.
- **Six chips first.** The status sheet shows six large chips, chosen by
  mode:
  - Convoy and Stay together lead with the Car and Delay rows.
  - Meet up leads with Running late, Can't find parking, Waiting here and
    "Here, where are you?".
  - Share live leads with Running late, Taking a break and Low battery.
- **More.** Opens the full list, plus a custom line of up to 24 characters
  ("At gate 3").
- **Customisable.** Settings → Quick statuses: pin, reorder or hide
  chips. The last used status moves to the front.
- **Clearing.** The chip of your active status reads "Clear". A status
  also clears when you start moving again (break and delay kinds), or
  after 30 minutes.

### How others see it

- A small pill on the member's map marker and in the member row ("Need
  fuel · 2 min"), with an icon rather than an emoji, to match the app.
- A toast for everyone, and a low-importance notification when the app is
  in the background, using the existing alert path.
- Help kinds (Car, Lost) add the nearest bud by route ETA ("Rohan is 4
  min behind you") and a one-tap reply: "On my way", "Waiting for you" or
  "Seen". Replies show under the status, so nobody asks twice.

### Data

- `room_members.status jsonb` holds `{ k, text?, mins?, at }`. It is set
  by a `set_status()` RPC that stamps the sender as `auth.uid()`, the
  same reason SOS isn't a peer broadcast: a broadcast's sender id can be
  forged. It reaches everyone through the existing `member_change`
  broadcast.
- Replies are lightweight `evt` kinds (`status_ack`) addressed to the
  status owner. An older build drops them as unknown, which is harmless.
- One active status per person; a new one replaces the old.

**Ships:** migration + OTA. Auto low-battery is in the 0.3.0 APK.

---

**Part 2 (built):** the status shows under each person's face on the map
(help kinds in amber), and stopped kinds (puncture, breakdown, break, food,
washroom, waiting, "where are you?") clear themselves after 90 s of steady
moving, once they're 3 min old. Still to do: pin and reorder chips,
"On my way" replies.

## 2. Regroup pins

Convoys split at signals, and whoever is ahead keeps going. Today the
leader can only change the destination, which loses the real one. A
regroup pin is a temporary stop in front of the destination: "Pull over at
the Shell on NH48". Everyone routes to it, the room sees who has reached
it, and when the leader taps Continue, routes go back to the destination.

### Flow

- **Who:** the host, the Convoy leader, and co-hosts (from event rooms).
  Anyone else can ask, using the "Taking a break" status, and the host
  turns it into a stop with one tap.
- **Where from:** a "Regroup" button in the host tools offers:
  - **Here:** where the leader is now, for pulling over.
  - **Next fuel or rest stop along the route:** from the places function,
    using the petrol and rest categories that already exist.
  - **Pin on map:** the existing long-press and adjust-pin flow, which
    gains a choice between "Make this the destination" and "Regroup here".
- **What everyone sees:**
  - a banner, "Regroup at Shell, NH48 · 6 min · 2 of 5 there"
  - their route switching to the stop
  - "Navigate" handing the stop to Google Maps
  - a notification if the app is in the background
- **Done:** when everyone is there, the leader sees "Everyone's here ·
  Continue". Continue clears the stop and every route returns to the
  destination. The leader can also continue early ("Rohan will catch up").
- **Arrival at the stop:** the same radius rule as the destination, but no
  "You've arrived" card. A light "At the stop" mark is enough.

### Data

- `room_destinations` gets `kind` (`final` | `stop`), with at most one
  active stop per room for now. Event rooms lift that to an ordered list.
- `set_stop()` and `clear_stop()` RPCs check host, leader or co-host, and
  the existing destination triggers broadcast the change.
- Per-member "reached the stop" is computed on each phone, the way
  arrival is now. Nothing new is stored.

**Ships:** migration + OTA.

**Built (first pass):** the stop lives on `rooms.stop` (not a destinations
row, so older apps can't mistake it for the destination). Long-press →
"Regroup here" for the host or Convoy leader; the banner with "N of M
there", Navigate and Continue; the stop pin; a toast or notification for
everyone else. Still to do: "Here" (my position) and "next fuel or rest
stop" as one-tap choices, turning a "Taking a break" status into a stop,
co-hosts once event rooms add them.

---

## 3. Web viewer

The friend without Buds, often the one with an iPhone, gets a link that
opens a live map in their browser: everyone's position, the destination,
who has arrived, and statuses and stops once 1 and 2 exist. They watch;
they don't share. It works for one trip and stops when the trip ends.

### Key idea: a viewer is a member who only watches

Rooms already have a `spectator` role, and the realtime rules already let
members receive. The browser does what the app does:

- It signs in anonymously. supabase-js works in a browser, and the anon key
  is public by design.
- It calls `join_room(code, name, 'viewer')`.
- It subscribes to the private `room:<id>` channel.

No new access path, no new secret, and the host's existing tools (remove,
lock, end) work on viewers too.

### Rules

- **Off by default.** The host turns it on per room: invite sheet → "Let
  people watch in a browser". The setting is `rooms.settings.web_view`.
- **New role: `viewer`.**
  - Doesn't count towards the traveler limit, and is capped at 10 per room.
  - Can't send on the channel: the realtime send policy gets an
    exception, so a viewer can't fake presence or ticks.
  - Never shows on the map.
- **The host sees who's watching.** "2 watching in a browser · Asha,
  Dad", with Remove on each.
- **Name required.** The page asks "Your name" so the host knows who it
  is.
- **When it ends:** the page shows "This trip has ended" and drops its
  session when the room ends or expires, or the host turns web view off or
  removes the viewer.
- **Nothing kept.** The page shows only live positions, no trail. It
  stores nothing beyond the anonymous session in that browser tab.

### Page

- `buds-join.vercel.app/watch/CODE`, in the same Vercel project as the
  invite page.
- When web view is on, the invite page gains a "Watch in browser" button
  next to "Get Buds".
- MapLibre GL JS with the same OpenFreeMap basemap and the same calm style
  JSON as the app, so it looks the same.
- A bottom sheet lists members with their distance to the destination,
  arrived marks and statuses.
- Plain HTML and JS (no framework), like the invite page, so it loads fast
  on a phone.
- ETAs v1: straight-line distance and the last speed ("about 12 min").
  Real road ETAs can follow, using the existing route function.

### Risks

- **Forwarded links.** That's why the host chooses to turn it on, sees
  every viewer and can remove them, and why it ends with the room.
- **Anonymous sign-in limits.** Supabase rate-limits anonymous sign-ins
  per IP, which is plenty for groups. Add a captcha only if abuse shows up.

**Ships:**
- migration: the `viewer` role, the send policy and the setting
- the web page (Vercel deploy)
- an OTA for the app side: toggle, viewer list and share text

No APK.

---

## 4. Event rooms

A trip is one ride. An event is a day, or a weekend, with several places
and a schedule: a wedding (ceremony → lunch → reception), a road trip day
(breakfast → viewpoint → hotel), a college fest, a trek. Today that means
a new room for every leg, re-inviting everyone each time.

An event room is joined once and lives for the event. It has an
itinerary, and it shares only while a leg is under way. That keeps Buds a
trip tool, not a tracker, even across a weekend.

### Built in parts

| Part | Adds | Ships |
|---|---|---|
| E1 Itinerary | Event as a fifth create flow. Ordered stops, each with an optional time. The room routes to the current stop; "Next stop" (host or co-host) moves everyone on. Co-hosts. Lives up to 72 h | server + OTA |
| E2 Schedule | "Leave by 7:10 to make the 7:30 reception", from the route ETA. A reminder before each leg. Sharing pauses between legs and resumes with a nudge when the next leg starts. Planned trips become one-stop events | OTA |
| E3 Cars and teams | Put people in cars (or teams). Each car is its own convoy inside the event; the map can show one car or all. Shows who's driving and who's a passenger (passengers don't need to share) | server + OTA |
| E4 Stop details | Per stop: a note (parking, gate, dress code), a contact, and an "arrived" count. Read-only for guests | OTA |

### Data (E1)

- `rooms.kind`: `trip` | `event`.
- Stops are `room_destinations` rows of kind `stop` with an `idx` and an
  optional `at`. The regroup work (design 2) already introduces `kind`.
  `rooms.current_stop_idx` says which stop is active.
- `room_members.is_cohost`. Host checks become host-or-co-host.
- Expiry: events allow up to 72 h. Position retention stays per leg, so
  the retention rules are unchanged.

### E1 as built

- Create: "Event" in the chooser asks only for the first stop (required),
  how long it runs (12–72 h) and the arrival radius. Stops are added as
  you go, from the itinerary screen (search) or by long-pressing the map
  ("Add to itinerary"); upcoming ones can be removed. Up to 20.
- Data differs from the sketch below: the itinerary is `rooms.itinerary`
  (jsonb) with `rooms.kind` and `rooms.current_stop_idx`, and the current
  stop is written to the room's destination row, so routing, arrival, the
  map, the invite page and the web viewer needed no change. Moving on also
  resets arrivals and clears any regroup stop. Helpers live in a `private`
  schema.
- Legs behave like Meet up (everyone heads to the stop, ETAs, arrivals),
  not Stay together: across a day spread over a city, "drifted" alerts
  would be noise. Convoy legs wait for E3's cars.
- Co-hosts (`room_members.is_cohost`, host sets them in room settings) can
  add, remove and move on, and set regroup stops.
- In the room: a bar with "Stop 2 of 4 · Lunch · Next: Reception" and
  Next stop for the host and co-hosts; everyone gets "Next stop: …". When
  everyone has arrived, the arrival card offers Next stop instead of End.

### E2 as built

- Stop times: the host or a co-host taps a stop in the itinerary and picks
  a time (the planned-trip picker). Migration 0020, `set_event_stop_time`.
- "Leave by 7:10 for 7:30" in the event bar: from your route ETA on the
  way to the current stop, or a rough drive estimate (straight line × 1.3
  at 35 km/h, "Leave around") for the next stop once you've arrived. Past
  leave-by it says "About 12 min late (7:42)". 5 min buffer.
- A local reminder 10 min before your leave-by, rescheduled only when it
  moves by 5 min or more.
- While waiting at a stop (arrived, a next stop, at least 30 min to go):
  Pause in the event bar turns sharing off, and it comes back on when the
  group moves on (with "Sharing is back on"). Remembered for the app
  session only.
- Not yet: planned trips as one-stop events.

### E3 as built (cars)

- Layout compared in `docs/refs/mockups/event-cars.html`; chose a cars
  screen plus car labels on the map, over grouping the sheet's list or
  per-car map chips.
- Data: `rooms.cars` (jsonb `[{id, name}]`, up to 12) and
  `room_members.car_id` / `car_role` (driver or passenger), migration 0021:
  `add_event_car`, `remove_event_car`, `set_member_car`.
- Anyone joins a car or says "I'm driving" (one driver per car; the old
  one becomes a passenger). The host and co-hosts add and remove cars and
  move people: tap a person, then "Put them here" or "They drive".
- Map: a car shows once, as its driver, labelled "Swift · 3"; passengers
  of a sharing driver are left off. A passenger whose driver is sharing
  gets "Stop my sharing" (sharing stays on by default).
- Sheet: a "Your car: Swift" / "Pick a car" chip opens the cars screen.
- Not yet: per-car "falling behind" (Stay together inside a car), per-car
  ETAs in the list, and teams that aren't cars.

### Open decisions (before E1, now decided as above)

- **Does an event need a fixed itinerary at create, or can stops be added
  as you go?** Recommended: as you go, with the first stop required.
- **Do all modes apply to legs, or does an event always behave like Stay
  together?** Recommended: Stay together by default; Convoy per leg via
  E3's cars.

---

## 5. Ongoing notification

While a trip is running and the app is in the background, the
notification shade should answer "where is everyone?" without opening
Buds. Today it only says "Buds is sharing your location".

### Content

Modelled on Incline's rest notification (`src/widgets/rest-notification.tsx`
there):

- system greys, no brand card
- one notification, replaced in place
- a low-importance channel, so it never makes a sound
- plain text actions at the bottom right

```
Buds · Juhu Beach                         7:42 PM
3 of 5 there
You 12 min · Asha 4 min · Rohan 15 min
Regroup at Shell, NH48 · Rohan: Need fuel
                              Open   I'm here   Stop
```

- **Header:** where everyone is going, and the clock time you'll arrive
  (not a ticking timer: ETAs change by minutes, not seconds).
- **Line 1:** how many have arrived.
- **Line 2:** you first, then up to two others: the nearest and the
  furthest behind.
- **Line 3, only when there's one:** the most recent stop, status or
  alert. SOS never waits here; it keeps its own loud alert.
- **Actions:**
  - **Open:** the room.
  - **I'm here:** checks in, only near the destination.
  - **Stop:** ends sharing in Share live, leaves the room elsewhere, with a
    confirmation in the app.
- **Collapsed:** the header plus line 2.
- **Updates:** only when something visible changes (an ETA minute, an
  arrival, a status), at most every 15 s. No JS work each second.

### As built (0.3.0)

- **Files:** `features/notice/build.ts` makes the text,
  `widgets/trip-notification.tsx` lays it out, `features/notice/tripNotice.ts`
  posts it, and the room session drives it.
- **One notification, not two.** `patches/expo-widgets` adds the id
  `"service"`: it renders into the notification the location service already
  shows, in the service's own channel. It never posts while the service isn't
  running, so nothing can be left behind.
- **Where it differs from the design above:**
  - The action is **Pause sharing / Resume sharing** instead of Stop. It can
    be undone, so it needs no confirmation in the app.
  - There's no **Open** button: tapping the notification opens the room.
  - While a regroup stop is set, the header and times are for the stop.
- **Needs the app process.** The location service keeps it alive. After a
  cold background restart the plain text shows until Buds is opened.
- **Android only**, and not in an APK older than 0.3.0.
- The `expo-widgets` config plugin isn't used: it's only for home-screen
  widgets, and it would add an iOS widget target.

## Widgets, trip photos, hold to talk (approved and built 22 Dec 2026)

Proposals, mocked in chat, nothing built. The user wants widgets and trip
photos looked at first and hold to talk later.

### Widgets (Android)

`expo-widgets` is already in the app for the trip notification. New names,
sizes and picker previews need an APK; layouts after that ship as updates.

| Widget | Size | Shows |
|---|---|---|
| Trip | 4x2 | The road: everyone's dot between start and flag. Next trip, or "Where to next?", when there's none on |
| Pair | 2x2 | The Pair's pose follows the trip, with the count in words |
| Start | 4x1 | Meet up, Convoy, Share live, Scan |
| Memory | 2x2 | One photo from a past trip. Comes with trip photos |

- Widgets can't run code by themselves. The room session posts, like the
  trip notification: only on a visible change, at most once a minute.
- Arrival **times**, not "12 min": a time stays true if the phone stops
  Buds and the widget can't redraw. For the same reason, weekdays, never
  "tomorrow".
- The Pair is one picture per pose. Widgets don't animate it.
- Only bold and regular of the system font. No serif, no Inter.
- `openURL` (58.0.33) opens a screen from a tap, so Incline's `open:` patch
  isn't needed. Its picker previews and midnight refresh are.
- Reuse `features/notice/build.ts` for the words, as pure data with tests.

### Trip photos

- **Temporary.** A private album per trip, deleted 7 days after it ends.
  Small copies stay on each phone, so the recap keeps its pictures.
- System photo picker (no gallery permission). The phone shrinks each photo
  to 1600 px plus a 400 px thumbnail and drops the location data.
- Private Supabase bucket. `is_room_member` only covers people still in the
  room, so reading needs a "was on this trip" check. Kicked: no access.
- Files must be deleted through the Storage API, not SQL (SQL leaves the
  file behind), so the hourly job calls an edge function.
- Free plan: 1 GB stored, 5 GB downloaded a month, no server resizing. At an
  assumed 325 KB a photo and 40 photos among 5 people: 13 MB stored, about
  52 MB downloaded. Room for about 75 albums at once and 95 a month. Limits:
  20 photos a person, 100 a trip.
- Also needed: remove your own, host removes any, report a photo, Delete my
  data, privacy policy and Play form (photos are now collected).
- **Built (22 Dec 2026)**: migration 0023, `supabase/functions/photo-cleanup`,
  `src/features/photos`, `/album/[id]`, `/card/[id]`, the Trip photos widget.
- **Live since 23 Dec 2026**, tested there end to end: private to the trip,
  size and type limits, taking a photo back, expiry, and the files really
  going. One limit: someone who already downloaded a photo can fetch it again
  for a while after it's taken back, from Supabase's CDN and only with the
  same sign-in. Nobody new can.
- **Recap card**: photos, route and distance as one picture made on the
  phone. No server, works without the album.

### Hold to talk

- **Built (22 Dec 2026)**: `src/features/talk`. Off for everyone with
  `app_config` row `talk` = `{"on": false}`. The unknowns below still need
  two phones.
- Record while held (up to 15 s), then send the clip over the room channel.
  At 24 kbps, 15 s is about 60 KB as text, under the 256 KB message limit.
  No storage and no new server.
- Not live: it arrives a second or two after you let go. Live audio needs a
  media server and keeps the microphone and radio on.
- Unknown until tried on phones: playing with the screen off, talking over
  music, Bluetooth car audio, and dropped clips on weak signal (channel
  messages aren't sent again).
