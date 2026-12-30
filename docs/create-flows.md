# Create flows

Each trip type now has its own screen (`src/app/create/<slug>.tsx`) instead of one form with a mode switch. `/create` is a chooser ("What's the plan?"). Ideas and Share live go straight to the matching flow through `createHref`; a picked place goes to `/create` with the place set, which asks "How are you going?" (docs/design.md).

Every flow screen follows the same order (`src/features/create/parts.tsx`), in line with `docs/design.md`:

1. Hero: the trip's art and one sentence on how it works.
2. The questions that belong to this mode, each a Segmented control whose caption explains the chosen value in plain words.
3. Trip name, which follows the picked place until you edit it. "My location" does not rename the trip.
4. Options (a collapsed row that shows its current values): how many people share, and when the room ends.
5. A pinned CTA that names the trip ("Create meetup", "Start convoy"), with a summary line above it.

| Flow | Mode | Questions | Setting sent |
|---|---|---|---|
| Meet up | converge | Where are you meeting? · Counts as arrived (30/75/200 m) | `arrival_radius_m` |
| Convoy | leader | Who's leading · Warn when someone falls behind by (250 m–2 km) · optional destination | `separation_alert_m` |
| Stay together | formation | How close should everyone stay (100 m–1 km) · optional destination | `formation_radius_m` |
| Own way | multitrack | How it works (3 steps) · Where are you going · arrival | `arrival_radius_m` |
| Share live | solo | Share for (1h/4h/12h/until I stop) | none |

## Evaluation notes (emulator)

- Meet up from Home: layout fits at 1080 px width, the Segmented labels don't truncate, the summary line reads "Pin it later · ends in 4h", and the room opens with the pin and arrival ring already set.
- Fixed in this change:
  - The Home preset passed its own name and 12h, so the trip name never followed the place and the length disagreed with the flow. Presets no longer send a name, and Meet up now lasts 4h.
  - The chosen-place subtitle was cut off. It is now "Adjust on the map later", or "Where you are now" for My location.
  - Opening Options didn't scroll, so the panel stayed hidden behind the footer. It now scrolls into view.
  - "Meet at my location" arrived instantly and told a lone host "Trip done. End the trip". When you're alone the card now says you're the first one here and offers Invite. End trip stays on the sheet.
- Second pass: the chooser, Convoy (created, with a destination), Stay together, Own way, Share live, the search-pick round trip, and dark mode. Fixed:
  - The create error sat below the fold, so a failed tap looked dead. It now shows in the footer above the button.
  - "My location" offered a destination of where you already are on Convoy, Stay together and Own way. It's now only on Meet up.
  - The search screen in pick mode always said "Where are you meeting?". It now shows the flow's own question.
  - Cut-off text: the Convoy "You lead" subtitle, the Share live "Until I stop" (now "No limit", like Options), and Own way's step 3.
- Found in passing and shipped as its own fix: Photon answers 403 to Android's default `okhttp` User-Agent, so place search failed on Android whenever the Mapbox proxy didn't answer. Photon requests now send a Buds User-Agent.
- Still open:
  - The room sheet calls the mode "Follow leader" while the create flow says "Convoy". The mode labels in `src/modes/*` should match the flow titles.
  - Convoy with a destination still opens the "fine-tune the pin" step after create, even though you just picked the place. Leader-policy rooms could set it directly, as Meet up does.

## Ideas that would complement each flow

Across all flows:
- Open the invite sheet right after create, because a room with nobody in it is the most common dead end. This needs the E2E flows updated first.
- Remember the last-used settings per mode (arrival radius, gap, spread, length) and start from them next time.
- "Go again" from a past trip, pre-filled (planned/trip pages already pass params).
- The rejoin card shows "Traveler" for the host, because `setActiveRoom` uses role "traveler". It should say "Host".

Meet up:
- "Later" inside the flow (date/time chip next to the place), reusing the planned-trip path.
- An ETA-to-host chip on the invite ("Chris is 12 min away").
- Suggest the midpoint between buds once two or more have joined.

Convoy:
- Choose the leader before anyone joins, from your buds list. `set_leader` is host-only today.
- Regroup stops: a "Pull over at…" pin the leader can drop mid-route.

Stay together:
- A radius preview: a small map circle that grows as you pick 100 m to 1 km.
- Quiet hours for the drift alert (a market or venue where people split up for a while).

Own way:
- A per-person "I'll be there by" time instead of a live ETA, for people who don't want to share their route.

Share live:
- Stop automatically on arrival at a chosen place ("Share until I get home").
- Pick who sees it from your buds, instead of only through a link.
