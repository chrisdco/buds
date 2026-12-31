# How much data a trip uses

Measured 31 December 2026 from message and file sizes, not on a phone. Four
people sharing, all driving, everyone looking at the map: the worst case.

| What | How often | Per hour |
|---|---|---|
| Others' locations coming in | each every 2.5 s, about 0.4 KB | about 2 MB |
| Your location going out | every 2.5 s | about 0.6 MB |
| Routes and minutes | yours every 2 min, others every 5 to 10 | about 0.4 MB |
| Saved position (backup for the live one) | every minute | about 0.1 MB |
| Map while driving 40 km through a city | each area once, then kept | 1 to 2 MB |

So 4 to 5 MB an hour with everyone looking. With phones in pockets it's far
less: when nobody has the map open, everyone sends every 30 seconds.

Once, not per hour:

- **Offline map around the place**, saved on the phone that picks it:
  1.6 MB of map (2.6 MB before the box was halved), plus about 1.9 MB of
  letters and 0.1 MB of icons the first time.
- **Map along the route**, only when someone asks for it: worked out as about
  25 MB for Mumbai to Pune, not measured. The app says the size first.
- **App update:** about 3.5 MB each. Group small fixes into one.
- **Installing:** 36 MB.

## Battery

Not measured: an emulator has no real GPS or radio. After a real trip, read
Settings, Battery, Buds, and write down the hours and the percentage. If it's
too much, the first thing to try is asking for a location less often while
someone stands still or has arrived. Today the GPS is asked every 3 seconds
all trip long, because gaps on the map were the bigger problem.
