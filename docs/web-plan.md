# Buds in a browser: how far it goes

Proposed 30 December 2026. The user's direction: the phone app is the best
experience, so the browser version shouldn't give the whole thing away, and
iPhone gets its own build. Not agreed in detail yet. The build list for the
middle column is https://github.com/chrisdco/buds/issues/187.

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
3. Share from the phone browser. No new APK: a migration, the page, an OTA.
4. iPhone app, once real trips show Buds is worth the membership.

## Decisions

Proposed answers to the open questions in the issue, plus one of our own:

- **On or off by default?** On for new trips, with a switch for the host. The
  issue says off. But a browser guest sees and shares what an app guest with
  the same code already does, and off means the iPhone friend hits a wall
  until somebody finds a setting. Watch-only links stay off by default:
  watching without being seen on the map is the one that needs a yes.
- **Installing halfway:** "Get Buds" on the page stops the browser's sharing
  first, so the same person is never on the map twice.
- **Statuses from the browser:** not in the first version.
- **A separate limit for browser guests:** no, the trip's limit covers them.
