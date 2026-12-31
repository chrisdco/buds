# Buds in a browser: how far it goes

The direction: the phone app is the best experience, so the browser version
doesn't give the whole thing away, and iPhone gets its own build. Joining
from a browser, on by default, agreed 31 December 2026 and built the same day
(https://github.com/chrisdco/buds/issues/187). The look it follows is
`refs/mockups/browser-join.html`.

## The rule

**The browser gets you into one trip. The app is for having trips.**

A browser guest was invited to somebody else's trip, today, and may never
come back. Whatever they need to be found and to find the others is free.
Whatever needs the phone's help (screen off, alerts, a history) is the app.

It isn't a second app and isn't inside the app: it's the invite link. The
same link opens Buds when it's installed and the browser page when it isn't.

## What each one does

| | Computer browser | Phone browser | App |
|---|---|---|---|
| See everyone live, destination, arrivals | Yes, today | Yes, today | Yes |
| Share your own location | No: a computer isn't where you are | While the page is open | Yes, screen off too |
| Directions to the place | No | Opens the phone's maps app | Yes |
| "Running late" and other statuses | See them | See them | Send them |
| Start a trip, change the place, invite | No | No | Yes |
| Convoy, stay together, cars | See them | Join, but no gap alerts about them | Yes |
| SOS, alerts, trip photos, history, widgets | No | No | Yes |

## Why the limits are where they are

- **Screen off.** A browser page can't be relied on to share once the screen
  locks, most of all on an iPhone. That is the real difference, so say it
  plainly on the page instead of locking features away: "Buds stops sharing
  when you lock your phone. The app keeps going."
- **No SOS.** A button that might not send is worse than none.
- **No making trips.** Hosts keep a trip going, so a host has to have the app.

## iPhone

- The same code and the same server, so an iPhone app and an Android app are
  in the same trip with nothing extra to build between them.
- What it costs: an Apple Developer membership (99 USD a year). A free Apple
  ID only gives builds for your own devices that stop after 7 days, and no
  push. There's no link to hand out like the APK: friends install through
  Apple's TestFlight.
- What needs building: "Always" location permission and background sharing,
  the lock-screen live view (Android has the ongoing notification), widgets,
  the share target, push. Then real iPhones to test on.
- The browser version still matters after that: it's for the friend who won't
  install anything, on either phone.

## Order

1. Done: the invite page no longer offers Android buttons on an iPhone or a
   computer, and leads with "Watch in browser" when it's on.
2. 0.4.0 and a real trip on it.
3. Done: share from the phone browser (below).
4. iPhone app, once real trips show Buds is worth the membership.

## How joining from a browser works

- `/join/CODE` is the invite. `/trip/CODE` joins and shares, `/watch/CODE`
  only watches. Both are `web/invite/watch/app.js`.
- A guest is a normal traveler with `room_members.via_web` (migration 0024),
  not a new role. Sending, arriving, the trip's limit and removing someone
  needed no new rules, and an older Buds shows a normal bud.
- They're never made host or convoy leader: a closed tab would leave the
  trip without one. If only browser guests are left, the host stays as it is
  and the trip runs out by itself.
- `rooms.settings.web_join`: true on new trips, missing means off. Turning
  it off drops the guests who are in.
- The page sends the same ticks as the app and slows down the same way. It
  asks the screen to stay on. Behind a lock it stops, so the app shows
  "Browser · Paused, seen 3 min ago" and doesn't alert anyone that they fell
  behind (`isPausedGuest`).
- Minutes come from the `route` function, like in the app. If it doesn't
  answer, the row shows the distance.
- The name and session stay in that browser until they leave or the trip
  ends, so a reload is the same person. Stopped stays stopped on a reload.

## Decisions

- **On or off by default?** On for new trips, with a switch for the host. The
  issue said off. But a browser guest sees and shares what an app guest with
  the same code already does, and off means the iPhone friend hits a wall
  until somebody finds a setting. Watch-only links stay off by default:
  watching without being seen on the map is the one that needs a yes.
- **Share live:** its link opens the page as watch-only (`web_view` on,
  `web_join` off). One person shares, so a friend isn't asked for their
  location.
- **Help reaches everyone:** the page shows an SOS and the regroup stop. It
  still can't send an SOS.
- **Installing halfway:** "Get the app" on the page takes them off the trip
  first, so the same person is never on the map twice.
- **Statuses from the browser:** not in the first version.
- **A separate limit for browser guests:** no, the trip's limit covers them.
