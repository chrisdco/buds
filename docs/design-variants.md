# Layout variants

Where two designs are both good, both ship. Each person gets one, by a
stable 50/50 split for A/B experiments or by the default otherwise, and can
switch where the variant has a visible control. A switch is remembered on
the phone and beats the assignment. Code: `src/lib/variants.ts`; mockups:
`docs/refs/mockups/`.

The rule for adding one: mock the options, ship the recommended one as the
default, and add a variant only when the runner-up is a real alternative
someone might prefer, not a worse version of the same idea.

## Live

| Experiment | Arms (default first) | Split | Switch | Where |
|---|---|---|---|---|
| `carsSheet` | `grouped`, `flat` | A/B 50/50 | Cars screen, "Group the list by car" | Room sheet, half and full detent, events with cars |
| `carsMap` | `perCar`, `everyone` | default only | Cars screen, "One marker per car" | Map, events with cars |
| `mapPeople` | `faces`, `vehicles` | default only | Trip settings, "People on the map" | Map, everyone on the way ([car-view.md](car-view.md)) |

The sheet already changes with its detent: the peek leads with the trip
context ("Leave by 12:05", one pinned action), and pulling it up shows
the people, grouped by car or not depending on `carsSheet`.

## Considered, not live

- Room chrome (`room-chrome.html`): A stacked map banners (replaced),
  C everything in the sheet with a stop stepper. C is the candidate if the
  plan pill proves noisy; it would be a `planPlacement` experiment.
- Cars (`event-cars.html`): C per-car map filter chips. Worth adding for
  big events (5+ cars) as a lens, not as a variant.

## Measuring

Today the variant in use is tagged on crash and performance reports
(`v.carsSheet`), which is all the privacy policy covers. That shows whether
a variant crashes or slows things, not which one people prefer. Counting
switches and use needs product analytics (an event table or a service) and
a privacy policy line: not built, a decision for later.

Retiring a variant: keep the winner as the fallback, drop the other arm
from `EXPERIMENTS` (stored picks of a removed arm are ignored), and remove
its code path.
