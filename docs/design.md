# Buds — Design spec

Living spec. Every visual change should follow the laws below; deviations are
named at the bottom. References: Opal/Apple Health patterns via the sibling
Focus repo (`github.com/chrisdco/Focus`, `docs/design-references.md`) and the
Expo 8-principles framework
(Contrast, Hierarchy, Alignment, Proximity, Repetition, Balance,
White space, Unity).

## Laws

1. **No emoji in UI.** Glyphs must render monochrome cross-platform: native
   symbols via `components/AppSymbol.tsx` (SF Symbols on iOS, Material
   Symbols on Android, explicit per-platform names validated by tsc, text
   fallback always provided). Raw text glyphs are allowed only when
   text-presentation is forced (U+FE0E) or the codepoint is text by default
   (`← ⊕ ★ ● ›`). Emoji-only codepoints are banned.
2. **Uber duet + Inter.** Ink-black canvas, white primary CTAs with black
   labels, neutral grays; blue survives only as information (live codes,
   ETAs, links). Type is Inter only (`constants/fonts.ts`, exact family
   names, no bare `fontWeight` — Android can't synthesize weights):
   700 titles/codes, 600 labels/insights, 500 buttons, 400 body. Sizes come
   from the named scale in `constants/typography.ts` (display, navTitle,
   section, sheetTitle, rowTitle, rowSub, value, meta) — nothing under 12pt
   off the map. Chips/search are 999px stadium; CTAs are 56dp rounded
   rectangles (Uber "Choose Auto"); cards 16px.
3. **Confirms are native sheets, not system alerts.** Destructive or
   consequential choices go through `ConfirmSheet` (@expo/ui modal
   BottomSheet + scrim); `Alert.alert` remains only for pure notices.
   Callers `await requestConfirm()` — replacement resolves pending false,
   so no one hangs.
4. **One primary action per view, pinned.** The CTA sits in a
   `StickyFooter` (or the room sheet's footer), names the choice ("Create
   Converge room"), and never scrolls away. Pushed screens get `NavHeader`
   (← + centered title) — no "Back" buttons at the bottom. Map chrome is
   minimal: a back circle, recenter + SOS, everything else in the sheet.
5. **Settings stay flat.** Toggle rows are full-bleed with hairline dividers,
   48px+ touch height; heterogeneous blocks separated by spacing, not boxes.
   Cards are earned (map overlays, member cards), not default.
6. **Sentence-case section heads for hierarchy.** `SectionHeader` (22pt
   bold, Uber "For you") introduces sections; lists are `ListRow`s in a
   `GroupedCard`, options are `SelectableRow`s (selected = 2px white
   border). The deciding value (ETA, count) is the largest text in its row.
   `Label` eyebrows remain only inside dense settings forms.
7. **Sheets balance top-to-bottom.** Detail screens anchor actions at the
   bottom (`marginTop: auto`) so the primary CTA sits in the thumb zone;
   no top-packed voids.
8. **Honest states over blank screens.** Loading skeletons, waiting pills,
   empty states, and staleness labels (`Updated Xs ago`, `Last seen Xm ago`)
   — never a blank map or white screen.
9. **Tone tokens first.** `colors` + `space` in `constants/theme.ts` are the
   only source of palette/rhythm; new styles use them (migration of older
   literals is progressive, not big-bang).
10. **First run is minimal.** No signup wall (anonymous by design), value in
    ~90 seconds, inline teaching over carousels. Home carries a 3-step strip,
    not a tour.
11. **Permissions are double-prompted.** Our sheet explains the exchange at
    the moment of intent (Not now = harmless, never blocks); the OS dialog
    only follows Continue. Denials surface an inline banner + Settings
    deep-link, never a dead end. Never chain system dialogs.
12. **First-level IA is three tabs; settings has two homes.** Home (create /
    join), Trips (recents + rejoin), Profile (name, prefs, support) share one
    custom Android-targeted tab bar; room/create/join stay full-screen stack
    with no tabs. App profile home vs per-room settings stays split;
    destructive identity actions always confirm and verify.

## 8-principle audit (re-check on every visual change)

- **Contrast** — one white primary per view; `accent` blue is information
  only (codes, ETAs); destructive red reserved for end/kick; warning amber
  reserved for expiry/formation alerts.
- **Hierarchy** — map > insights headline > member cards; sheet: identity >
  route/position > actions; settings: section label > row value > caption.
- **Alignment** — 20px screen axis (`Screen`), 12px map-overlay axis; one
  axis per surface, never mixed on the same surface.
- **Proximity** — hairlines between same-type rows; spacing between blocks;
  toasts offset below the connection banner, never overlapping it.
- **Repetition** — one pill language (chips, top bar, FABs), one badge
  language (`HOST`, `★` leader), one toast shape.
- **Balance** — hero mass on top (map/sheet header), actions as fulcrum at
  the bottom, quiet lists anchor.
- **White space** — 16px section rhythm, 20px insets; the map itself is the
  breathing room on the room screen.
- **Unity** — no emoji, one accent family, member colors only on
  avatars/dots/routes/pins (never text), tabular numerals on codes/timers.

## Deliberate deviations

- `@expo/ui` is the default for native controls (ConfirmSheet BottomSheet,
  buttons, text) — except three hand-rolled keeps, audited per the expo-ui
  skill: RN `Switch` (universal Switch has no track/thumb tint, and our duet
  needs exact neutrals — platform tint modifiers would cost a file split for
  zero UX gain), flat settings rows instead of `List` (native `List` is iOS
  grouped-settings styling; law 5 mandates flat ink rows), and chips/steppers
  instead of `Picker` (compact map-adjacent language for 3–4 options).
  RoomSheet stays hand-rolled: universal BottomSheet is modal-only.

- Map markers keep per-member colors (wayfinding needs them; Focus's
  single-accent rule doesn't apply to a multi-actor map).
- Motion follows the expo-animation skill, with three keeps: member markers
  move in discrete jumps (ticks arrive every 2.5–20s and MapLibre markers
  aren't Reanimated views — per-frame geo interpolation would cross the
  bridge per marker per frame and imply a precision the throttle
  deliberately threw away; heading arrow + presence opacity carry the
  aliveness), full-screen map loads keep the honest spinner (a map canvas
  has no layout to skeletonize — shimmer is reserved for list rows like
  dest-search results), and press feedback is a 3% / 120ms scale on buttons
  and chips only (list rows highlight instead of scaling).
- Design tokens live in `constants/theme.ts` (`colors` + `space` + `radius`,
  law 9) — not the skill's `src/theme/` layout, and deliberately dark-only
  fixed hex rather than semantic `Color` APIs: the product is ink-black on
  every device (manifest pins `userInterfaceStyle: dark`), there is no light
  mode to adapt to, and iOS is deferred (#10) so dynamic/adaptive color
  buys nothing today. Revisit with the iOS lane. Same lane owns the keeps
  below: `elevation` stays over `boxShadow` (Android renders it; the
  translation is unverifiable without a device), `borderCurve` is skipped
  (iOS-only prop), filenames stay camelCase (established convention —
  renaming is churn, not drift), and QR black-on-white stays literal
  (scanner contrast requirement, not a theme decision).
- Expiry extend actions stay as chips (compact map-adjacent language),
  not full buttons — they are low-frequency host tools, not conversion CTAs.

## Illustrations (Phase B, Sept 2026)

Prod pattern (Uber/Notion rule): **raster for scenes, vector for simple.**
Complex scenes ship as build-time PNGs (`npm run art` → `assets/illustrations/`,
`@1x/@2x/@3x` via `scripts/rasterize-art.mjs` + `@resvg/resvg-js`) and render
as one native `<Image>` — a thousand-node SVG tree costs a thousand native
views on mount, a PNG costs one. Vectors (`react-native-svg`) stay for icons,
peep avatars, and small spots (<100 nodes). Node budget for any future scene:
~150 nodes or it gets rasterized, no exceptions.
- **Open Doodles scenes** (Nov 2026, CC0, by Pablo Stanley, same hand as our
  Open Peeps avatars): convoy / follow leader (`order-ride` <- roller-skating),
  venue / meet up (`destination` <- dancing), hike / stay together
  (`travel-together` <- strolling), pick up (`location-search` <- running),
  get home safe (`share-location` <- chilling). Raster time flips ink
  `#000000` -> `#FFFFFF` and pink `#FF5678` -> `colors.accent`, then crops
  the 1024x768 artboard to content. Sources in `assets/illustrations/src/`
  from `opendoodles.s3-us-west-1.amazonaws.com/<name>.svg`. Group scenes are
  the gap (every doodle is one person); fill with Open Peeps before reaching
  for a third set. Bundled art budget: ~10 scenes / ~500 KB; anything past
  that is served remotely.

- **unDraw scenes** (no attribution, commercial OK, decorative use):
  home hero (`ShareLocationArt`, primary `#6c63ff` → `colors.accent`
  `#4F8EF7`) and join art (`LocationSearchArt`, same recolor). Dark-theme
  note: near-black shapes (`#2f2e41`) read as night shading on ink —
  verified on-device, not assumed.
- **Open Peeps figure** (CC0, zero restrictions): empty-recents
  (`WaitingPeepArt`, sitting traveler; black↔white remap for ink theme).
- **Perf rule for art (Sept 2026, Trips lag + pop-in fixes):** `Slot` +
  `router.replace` remounts the whole tab on every visit, so tab art must be
  mount-cheap AND single-commit. Scenes ship rasterized (one native view);
  `PresetArt` is memoized; all bundled bitmaps decode up front
  (`Asset.loadAsync` in root layout, off the splash path) so screens paint
  complete — never placeholder-then-pop (a rAF-defer tried that; it read as
  a visible flash and was removed). Node count, not pixels, is what drops
  frames on mount: halftone dot fields get thinned at conversion
  (`--thin=FILL:N`, e.g. the travel-together globe went 1375 → 490 nodes).
- **Skipped deliberately:** Storyset (free tier demands visible
  attribution + link — hostile to a native app with no credits surface;
  revisit only with Premium) and ManyPixels (license is fine but no direct
  file access, and its flat style overlaps unDraw — one scene language wins).
- Preset tiles were monochrome symbols until the rail redesign below (a 64px
  medallion can't host a scene without turning to mud).
- **Round 2 (same session): Uber-style preset rail** — horizontal snapping
  cards (232px) with full-bleed cover-cropped scenes, then reworked to the
  Uber main-page "For you" circle grid (92px circles, badge on top edge,
  label below) once reference shots arrived. Meet up =
  `destination_fkst`, Follow leader = `order-ride_4gaq` (landscape, very
  Uber), Stay together = `travel-together_uhlf`. `TripPreset.image` is now
  `{ Art, vbW, vbH, fx, fy, window }`: circles show a zoomed focal window,
  focals picked against laptop renders (`scripts/preview-crop.mjs`) so no
  blind emulator rounds — resvg preview framing provably equals on-device
  framing (same bytes, same viewBox math). testIDs unchanged (e2e tests tap
  them). 4th tab deferred to a design discussion, not this pass.
- **Round 3: whole figures, no crops.** The focal windows looked fine in
  resvg but landed as fragments on device (a stroke, half a skate), and the
  Open Doodles figures read as nothing once cropped. Presets now carry
  `art: SceneArt` and circles fit the whole figure at 80% of the diameter,
  centered; Home idea cards fit it inside 70% x (160 - 32), centered.
  `scene(source, aspect)` gives every scene an explicit width and height
  (never `aspectRatio` alone) and `fitWidth` does the contain math.
  `scripts/preview-crop.mjs` is no longer used by the app.
- **Open Peeps people system (CC0):** `PeepAvatar` (7 faces A–H, deterministic
  hash by id) drives member cards, the profile identity medallion, and the
  create-screen "gather your buds" trio. White-on-ink remap baked at
  conversion. Paint never mutates post-mount (same Fabric rule as the tab
  pill fix).
- **Uber path language:** route lines get a soft white casing underlay on the
  dark tiles (`RouteLines` casing layer, same dash as the core).
- **Skipped with reason:** Storyset (attribution), ManyPixels (no direct
  files + style overlap), invite-screen art (QR is the hero; clutter risk),
  preset-tile medallions (64px mud rule above).
- **Library patch (patch-package, JS-only, no rebuild):**
  `patches/@expo+ui+57.0.17.patch` adds the missing `.catch()` to the
  `hide()` call in `@expo/ui`'s Android `BottomSheet` — without it, any
  native-side dismissal race (gesture/scrim/back-press, or activity teardown
  when backgrounding to Maps) surfaced as `Uncaught (in promise) Error:
  Call to function 'ModalBottomSheetView.hide' has been rejected`, and the
  stuck mount then wedged every later confirm invisible. Verified on-device:
  open → swipe-dismiss → silent logcat, room intact, reopen works.

## App icon (Nov 2026)

Default: the word "buds" in Geist Serif, white on solid black. Two
alternates can be picked in Profile → App icon (`expo-alternate-app-icons`):
a Geist Serif "b" and a Fraunces Black "b". Both fonts are SIL OFL, so fine
in a logo.

Sources are vector, one 1024 square each (black rect + one white glyph
path), in `assets/icons/src/`. `node scripts/render-icons.mjs` renders
everything from them:
- Default: `icon.png`, Android adaptive foreground and monochrome (glyph
  scaled by 72/108 so it reads the same size inside the visible area),
  `splash-icon-{light,dark}.png`, `favicon.png`, and the iOS Icon Composer layer
  `assets/expo.icon/Assets/glyph.svg` on icon.json's black fill.
- Alternates: `assets/icons/alt/<Name>-ios.png` (opaque) and
  `<Name>-android.png` (adaptive foreground), registered in app.json.

To change the default, set `DEFAULT` in the script and re-run. To add an
alternate, add a source SVG, an `ALTERNATES` entry, the app.json plugin
entry and an `OPTIONS` entry in `src/features/profile/AppIconPicker.tsx`.
Icons only change on device after a native rebuild; switching on Android
swaps the launcher entry and can close the app once.

## Type identity (Nov 2026)

Headings (`display`, `section`, `sheetTitle`) are Geist Serif Regular, the
icon's typeface, so the app reads as Buds rather than an Uber clone. Rows,
buttons and meta stay Inter. Geist Serif ships one weight, so headings are
a size step larger than the old Inter Bold ones instead of heavier. The
font is `assets/fonts/GeistSerif-Regular.ttf` (SIL OFL, license alongside),
converted from the `geist` npm package's woff2. Revert in one line: set
`HEADING` in `src/constants/typography.ts` back to Inter Bold.

## Future review (optional): screen transitions

Deferred until the app has moved (post-device-verification / weekly tester
use). Standard cleanup comes first; a shared-element library only if a hero
moment is wanted.

- **screen-choreography.dev (`react-native-screen-choreography` v0.5.2,
  pre-1.0):** one retained native subtree moves Source owner → native overlay
  → Destination `Target` via `react-native-teleport`; React ownership stays
  at source. Model is `ChoreographyScreen(screenId)` + `groupId` (e.g.
  `artwork.42`) + `defineTransition({ motion, shared: { hero: { kind:
  'bounds'|'surface' } }, enter/exit })` on a single 0→1 expansion clock
  (back is 1→0). Expo entry is
  `react-native-screen-choreography/expo-router` (`ChoreographyProvider` in
  root layout, `animation: 'none'`, detail as `containedTransparentModal` +
  transparent content, `useChoreographyRouter.push/back`, `groupId` per item,
  standalone fallback for deep links with no mounted source). Examples:
  Gallery (photo hero), Wallet (multi-role + reveals), Wallet-setup (panel
  expands to next step).
- **Fit vs Buds (checked Sept 2026):** stack matches (SDK 57 / RN 0.86.3 /
  Reanimated 4.5.1 / Screens 4.26 / Fabric) but costs are real — native
  rebuild + dev-client (no Expo Go), Stack-only (our tabs are `Slot` +
  custom `TabBar` with `router.replace`, so not eligible), invasive wrappers,
  pre-1.0 breaking risk. Only candidate worth piloting: `MemberList`
  avatar → `room/[id]/member/[uid]` avatar header (`bounds` hero + title/stat
  reveals). Do NOT shared-element the MapLibre map (trips/home cards →
  room) — fade/slide only.
- **What people usually do (do this first):** standardize Stack
  `animation`/`presentation` per route (`slide_from_right` pushes,
  `slide_from_bottom`/`fade_from_bottom` modals for create/join/invite,
  `animationDuration` ~250–350ms); iOS 18+ native zoom via Expo
  `Link.AppleZoom`/`AppleZoomTarget` for a cheap hero (graceful fallback,
  Stack-only, avoid with headers); Reanimated `entering`/`exiting`/`Layout`
  on lists + tab pill with reduced-motion respect; keep current press
  3%/120ms + sheet springs. Alt lib with presets (Instagram/AppleMusic):
  `react-native-screen-transitions` via `withLayoutContext` — same
  dev-client cost. Revisit when motion, not stability, is the constraint.

## Color (Dec 2026)

Reference: Uber's Base greys (`#161616`, `#292929`, `#383838`, text
`#DEDEDE`). We sit between those and our old near-black set, so the page
stays deep and the white button still stands out. All values live in
`constants/theme.ts`; the map's in `services/map/basemap.ts`.

- **Soft, never pure, in the dark.** Page `#121213`, text `#F0F0F0`.
- **Separate by fill.** page, card (`surface`), control or tile on a card
  (`surfaceAlt`), pressed or track (`raised`). One step at a time; no
  outlines to rescue a weak step.
- **The dark map is lower than the cards**, so the room panel keeps an edge.
- **Two versions of each status color.** `accent`, `danger`, `success` are
  fills and marks. `accentText`, `dangerText`, `successText` are for words
  and icons on our greys. White labels go on `danger`, never on `dangerText`.
- **People's colors** are for rings, route lines and ETA chips, with black
  labels. Never for text on a grey.
- **The Pair** has fixed colors in both themes and is never a person's color.
- **The launch screen is the page color**, with the wordmark in the text
  color. It follows the theme picked in Buds (`modules/app-night-mode`;
  Android 11 and older can only follow the phone). `LaunchScreen` hands over: wordmark
  out (140 ms), then the page opens onto Home (240 ms); reduced motion only
  fades.
- **No hex in screens or components.**

`constants/__tests__/theme.test.ts` enforces these: 4.5:1 for words, 3:1 for
marks, even grey steps, the map edge, and no stray hex.

## Profile and Settings (Dec 2026)

- **Profile** is you, your buds, your places, laid out like a bud's page
  (ringed face, serif name, one quiet line). Nothing is edited in place:
  "Edit profile" has the name and the faces, the gear has Settings.
- **Your face is shared** (Dec 2026, migration 0025): a photo, a drawn face or
  your initial, the same in every list and on the map (`BudFace`). Photo first,
  "Or pick a face" under it. Seen by people you've been on a trip with.
- **Settings** is one short page. Each row shows its current value; a
  yes/no or a two-way choice is changed right there, and anything with more
  choices or an explanation gets its own page (Appearance, Notifications,
  Privacy and data, Help).
- **Rows:** bare 24px icons (`plainIcon`) and small dim group labels
  (`GroupLabel`). Icon tiles and serif heads are for content (trips, places).
- **`ToggleRow`**: the whole row is the switch.
- The face you pick is on your phone only; buds see one chosen from your id.
  Edit profile says so. Sharing it needs a server change.

## Trip context (Dec 2026)

Regroup stops and event legs used to float as stacked banners over the map,
each with its own buttons (two competing primaries, half the map covered).
Compared three layouts (mockup: `docs/refs/mockups/room-chrome.html`) and
chose B:

- **Map:** only a quiet stadium pill for events, "Stop 2 of 4 · Lunch ›",
  which opens the itinerary. Regroup has no map overlay beyond its pin.
- **Sheet peek (`TripContext`):** a kicker ("Regroup at Shell · 2 of 5
  there" or "Stop 2 of 4"), the deciding line as `value` ("Leave by 12:05
  for 12:30"), a sub line ("Lunch · then Reception"), and quiet secondary
  chips (Navigate, Pause sharing). Hairline below, then the usual header.
- **One pinned action follows the day:** "Continue to Lunch" while a regroup
  stop is set (host, co-host or leader), "Next stop: Reception" once
  everyone's at the stop (host or co-host), otherwise the trip's usual CTA.
  The arrival card no longer repeats Next stop.
- **Pushed screens** (itinerary, stop time) pin their primary in
  `StickyFooter`; secondary actions stay in the scroll as ghost buttons.
- **Colour:** the regroup pin stays amber (a formation alert, law 2's
  reserved use); help statuses (puncture, breakdown) are amber as alerts;
  co-host and other row actions are plain text, not blue.

### Map top (Dec 2026)

An event's map named the stop three times and stacked three labels over the
pins. Now one bar beside the back circle carries it ("Stop 2 of 4" over the
place; tap for the itinerary), the pin stands alone, and the sheet says only
what's next. "Estimated routes" is a quiet note (inside the bar for events, a
small grey pill elsewhere): amber stays for alerts. The lens chips get the
full row above the sheet; the button column sits above them and the camera
frames people clear of both. Options: `docs/refs/mockups/map-top.html`.

Workflow from here: mock options first, pick one, build, then compare real
emulator screenshots with the mockup before merging.

## Trips, trip icon and the Pair (Dec 2026)

Mockup: `docs/refs/mockups/trips-pair.html`.

**Trips tab stays a glance.** Upcoming, the latest 4, then "See all N
trips". The rest is a page of its own (`src/app/all-trips.tsx`): by month,
with search once there are 8 or more, not endless scroll in a tab. A bud's page
does the same after 5 (`/all-trips?bud=`). The phone keeps 200 trips (it
used to drop the 21st silently); the path map is kept for the latest 20.

**Trip icon.** Optional: the host picks one of a short list of emoji
(`src/lib/tripEmoji.ts`) beside the trip name or in Room settings. It lives
in `rooms.settings.emoji`, so everyone sees the same one; unknown values
are ignored. No pick keeps the trip type's icon.

### The Pair

Two little buds, blue and teal, who wait, travel and arrive together
(`src/components/Pair.tsx`). A cousin of Incline's Tilt with the same
manners:

- Small (34-44 px high), one per screen, never on the map itself: there it
  would read as a person. Settings, "The Pair", turns it off, and each
  place falls back to what it had before.
- Decorative to screen readers. Reduced motion shows the final pose, still.
- Motion says something: a pose starts from wherever the buds are, so
  poses run into each other. At rest they only blink, glance or (rarely) nod,
  and stop after a couple of minutes.

| Pose | Means | Where |
|---|---|---|
| `waiting` | nobody else yet | member list when you're alone; empty All trips |
| `moving` | on the way | loading a room, joining, invite |
| `searching` | nothing found | place search, All trips search |
| `together` | everyone's here: they bump and hop | arrival card |
| `arrived` | you're there: the two become one pin | arrival card |
| `over` | leaning, eyes shut | a trip that just ended |

The **Dot** and **Pin** from the mockup stay as shapes, not extra
characters: `arrived` already goes pair, dot, pin. More of those, and hidden
extras (nods on a tap, like Tilt), are for later.

## Reference patterns adopted (Uber / Google Maps / Life360)

Shared grammar, Buds brand. Learn the pattern, not the pixels.

- **Google Maps — 3-detent non-modal sheet** (`RoomSheet`): peek (headline) /
  half (trip panel) / full (trip card deck), no scrim, map interactive
  behind, drag handle + tap-to-cycle, fling-aware snap. Camera bottom
  padding and logo/attribution position track the detent so framed content
  and ornaments stay in the visible strip.
- **Google Maps — self blue-dot language:** self marker carries the accent
  ring; others keep white. (No accuracy halo: our throttle quantizes
  positions, so a halo would imply false precision.)
- **Google Maps — share-duration:** expiry chips are the analogue of Maps'
  "share for 1 hour"; non-hosts always see the countdown line.
- **Uber — destination search + adjust:** "Where to?" pill over the map,
  bold-name/dim-address/distance rows, then a fixed-center-pin adjust step
  (drag the map, pin stays put) before the native confirm. Search never sets
  directly — picks seed adjust mode, where the existing policy gates apply.
- **Uber — trip progress + dark map:** arrived/travelers progress bar under
  the insights headline; OpenFreeMap `dark` basemap so chrome stays legible;
  full-detent deck is the trip card (facts + action deck).
- **Life360 — Circles ≡ rooms**, member rows with live status, place
  alerts ≡ arrival/destination alerts, **Check-in ≡ "I'm here"** manual
  arrival (coexists with the auto detector; server-idempotent).
- **Uber — selectable rows:** map markers toggle camera focus with a ring;
  list cards mirror the set with a bright selected border. One focus follows,
  several fit; the chip names one ("Following X") or counts many
  ("Focusing N") and clears on tap. FABs float above the sheet at every
  detent so focus stays reachable.
- **Explicitly not adopted:** member battery % (needs a presence/tick
  protocol change — P3), driving reports/crash/SOS-dispatch (out of scope),
  multi-Circle switcher (one active room; revisit with real demand).

## Widgets (22 Dec 2026)

Android home screen. Each answers one question; the look changes with the
trip, the layout doesn't. Mockup: [widgets](refs/mockups/widgets.html).

| Widget | Answers | Code |
|---|---|---|
| Trip, 4x2 | How's everyone doing? One road, a dot each, a flag | `src/widgets/trip.tsx` |
| The Pair, 2x2 | Same, in a glance | `src/widgets/pair.tsx` |
| Start a trip, 4x1 | How do I get going? Four taps | `src/widgets/start.tsx` |

- **Words that stay true.** "You arrive 12:52", "Friday 6:00 PM". Never
  "12 min" or "tomorrow": nothing redraws a widget while the phone sleeps.
- **Never stale.** Views are a queue, each with an end time. After an hour
  without news a trip turns into "Still on this trip?", then what's next.
  Trip and Pair redraw hourly by themselves for this.
- **Quiet.** Dots move in 5% steps, at most once a minute; arriving, and
  leaving the app for the home screen, show at once. No timers of their own (`features/widgets/post.ts`).
- **One color that matters.** Greys from the theme, the road in the accent,
  people in their own hue. Black or white button, never a colored one.
- **Light or dark like Buds**: the theme picked in the app, else the phone's.
- **Nobody on the road** (between trips): the Pair sits on it, given height.
- **Fits what it gets.** Launchers give 4x2 anything from 96 to 220 dp: the
  button row goes first, then the road.
- Only bold and regular exist, at most 10 children per row, column or box,
  explicit widths. `layouts.test.tsx` runs the compiled layouts in every
  state and size; `WIDGET_PREVIEW=<file.html>` draws them as a page.
- Pictures are vectors from `scripts/render-widget-art.mjs`. Names, sizes and
  picker previews need a new APK; layouts ship as updates.

## Trip photos (22 Dec 2026)

Mockup: `docs/refs/mockups/trip-photos.html`.

- **When it's offered**: once everyone is there (arrival card, Trip widget)
  and on the trip's page for a week. Never while anyone is still driving.
- **Picking** is the phone's own picker. The promise sits where it matters:
  the empty album says location is removed, the footer says who can see.
- **Uploads belong to the store, not the screen.** A picked photo is in the
  grid at once, dimmed with a spinner; no signal turns the spinner into an
  arrow and one quiet line. Tapping it offers to stop. No error dialogs for
  something that fixes itself.
- **Motion**: squares pop in 28 ms apart (first nine only), the rest slide up
  when one goes. A photo opens out of its square (260 ms) and goes back into
  the square of whichever photo you ended on (200 ms). Pull down to close,
  pinch springs back. Reduced motion skips to the end.
- **The viewer is always dark**; the grid follows the theme.
- **"Save all" means other people's**: yours are already on your phone, and
  ones you saved don't save twice.
- **Recap card** is paper (`paper` in the theme) in both themes, since it
  leaves the app. The road is the real shape of the way you went, turned to
  lie flat and without a map, so it doesn't say where. Tap photos to swap.
- **Trip photos widget**: a print with its name under it. Month and year
  only, so the words stay true. A new photo each day, decided by the date.

## Hold to talk (22 Dec 2026)

- **One button with the map buttons**, for travelers, once someone else is
  in the room. Finger down records, finger up sends. A buzz says the
  microphone is open; the ring around the button is the 15 seconds.
- **Slide left to throw it away.** The button turns red and becomes a bin
  before you let go, so the result is never a surprise.
- **One bar beside the buttons** for everything else: your level while you
  speak, who is about to talk, whose voice this is (tap to stop), what you
  missed, and "Play again" for six seconds.
- **The first press asks for the microphone on letting go**, with the reason
  first. Nothing is recorded until it's allowed.
- **One voice at a time.** Messages queue, wait for spoken alerts and for
  your own recording. An SOS goes over everything.
- **Not kept.** A message that can't be sent now is dropped and says so:
  "turn left here" is no use in five minutes.
- **Screen readers can't hold**: activate starts, activate again sends.

## Picking a time (30 Dec 2026)

Mockup: `docs/refs/mockups/when-sheet.html`.

- **One sheet everywhere** (`features/planned/WhenSheet`): planning a trip,
  moving one, and the time for an event stop.
- **Days, then a wheel.** The next four days are buttons; a calendar covers
  the rest of the 30 days. The time is a wheel in 5-minute steps, 12 or 24
  hours like the rest of the app. It replaced two strips of up to 48 half
  hours that scrolled sideways.
- **The line under the title is the answer**, in words, and updates while the
  wheel turns. A time that can't be used says why in the same place.
- **Nothing changes until "Set time".** Closing the sheet keeps what was set.
- **Reminders can come early** (15 minutes unless changed). If that moment has
  already passed, it comes on time instead.

## Home's last line (30 Dec 2026)

- "Private by design" was three cards, cut off at the edge and half under the
  tab bar. It is one sentence now, and opens the privacy page.

## When the phone pauses Buds (30 Dec 2026)

- **Measured, not guessed** (`services/location/sharingGap`): the longest
  silence between locations from leaving Buds to coming back. Three minutes
  or more is mentioned once per trip, with how long it was.
- **Then the fix**: Android's own battery question, and on makers known for
  closing apps (Xiaomi, Oppo, Vivo, Samsung, Huawei) where their extra switch
  is. Nobody whose phone behaves sees any of it.
- **Asked before it goes wrong, once ever.** On the first return to Buds while
  sharing (usually from sending the invite), or after 20 seconds on the map,
  if Android says it may pause Buds. After a measured silence, sharing is also
  switched off and on, since "started" only means registered.
- **A quiet bud is looked up.** A phone without a live connection saves its
  position every 20 seconds, and the server doesn't announce those saves. If
  someone who should be sharing is quiet for 75 seconds, Buds fetches the
  saved position (every 30 seconds, every 2 minutes after 10 quiet minutes).
- **Still quiet: something to do.** Their page says it's where they last were
  and why that happens, with "Ask them to open Buds" as a ready message.

## Words and messages (30 Dec 2026)

- **"Trip" everywhere** people read. "Room" stays in code and links only.
- **Nobody is "Anonymous".** Starting or joining asks for a name; an invite
  link asks before it joins.
- **Messages rise above the tab bar** on Home, Trips and Profile, where the
  top of the screen is the search box. Everywhere else they drop from the top.

## Home, then "How are you going?" (30 Dec 2026)

Mocks: `docs/refs/mockups/home-simpler.html`, `how-are-you-going.html`.

- **Home asks one thing: "Where to?"** Under it, your places (one tap each),
  then two tiles for what needs no place: Share live and Join a trip. The
  six "For you" circles are gone: people had to choose between kinds of
  trip before they had said where, and three of the six were kinds.
- **The place first, then how** (Uber's order: where, then which ride).
  Every picked place (search, saved, recent, planned, shared from a maps
  app) lands on "How are you going?" at `/create`: Meet there, Drive
  together, Stay close. Before, a place always became a meet-up, so few
  people would have found the others.
- **One tap starts it.** The step sends the same settings the full form
  would (`WAYS` in `GoTogether.tsx`; a test compares the two). The form is
  one row away as "Trip details"; Several stops and Different places sit
  behind "More ways to go".
- No place yet: "Set location on map" at the end of search opens the full
  list of trip types.
- **Invite links** (needs the 0.4.0 build): the icon plugin copied the link
  filter onto every icon alias, so Android asked "Open with Buds or Buds?".
  `plugins/with-one-link-target.js` leaves it on the main activity only.
