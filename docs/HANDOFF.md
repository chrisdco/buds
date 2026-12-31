# Where Buds stands

31 December 2026. Update this page in the change that makes it wrong.

## Now

- `main` is what testers have (0.4.0).
- `feat/top-ideas` holds everything below, in one pull request: the comparison
  with other apps, its eight top ideas, the car views and the virtual drive.
  No database change, no new APK. **Merging sends it to the testers' phones
  and the website.**
- Before merging: the [phone checks](phone-checks.md), or at least ten minutes
  with two phones.

## What was built

| What | Read |
|---|---|
| SOS and the regroup stop on the browser page | [web-plan.md](web-plan.md) |
| Ready to go, travel type, route map, times as text, text message without internet | [competitors.md](competitors.md), section 6 |
| Share live only watches; "home safe" only when it's true | `src/lib/roomExit.ts` |
| Cars, ride along, Drive view, replay | [car-view.md](car-view.md) |
| A virtual phone and a scripted friend | [e2e.md](e2e.md) |

## Testing without a person

1. **On this machine:** types, lint, unit and screen tests. The browser page
   can be opened in Chromium with a stand-in server.
2. **The virtual phone** (GitHub Actions, free, about 20 minutes). Start it:

   ```bash
   gh api -X POST repos/chrisdco/buds/actions/workflows/e2e.yml/dispatches \
     -f ref=<branch> -f "inputs[only]=e2e/drive"   # leave the input out for the regular suite
   ```

   Read `gh api repos/chrisdco/buds/check-runs/<job id>/annotations` for one
   line per step, and `.../actions/jobs/<job id>/logs` for the rest.
3. **Pictures and the video** are in the run's `e2e-results` download. A
   Claude session needs the **buds** cloud environment for that; the Default
   one blocks GitHub's download site. Nobody has looked at them yet.

New case? Add a `step(...)` to `e2e/drive/drive.e2e.ts`. The scripted friend
is `e2e/drive/bud.ts`: it can start a trip, drive, send an SOS and end it.

## What the virtual phone taught us

- **Results on 31 December:** the drive passed all 12 steps, first try, in the
  last run. The regular suite passed 3 of 3.
- **The virtual phone itself crashes sometimes**, mostly in the meet-up test:
  2 of 5 runs on this branch, and one of 2 runs on `main` needed a second try.
  Android's own system went down, not only Buds. The cause is not known; the
  log now prints it. Run it again before believing a red result, and compare
  with `main` before calling it ours or not ours.
- **Smoothness** there only compares views. Cars cost about the same as faces,
  ride along 30 to 55% more. It has no graphics chip.
- **Animations must be on.** Off means "reduced motion", so nothing glides and
  the replay button is gone.
- **Buds asks things by itself** (battery, 20 seconds in). Answer it before the
  test, or it covers a step.
- **Say what was on the screen** when a step fails. Without it, one open menu
  looked like four broken features.

## Open

- [ ] Phone checks. All of them.
- [ ] Look at the drive's pictures and video.
- [ ] The five questions in [competitors.md](competitors.md), section 7.
- [ ] Two-wheeler minutes: a fair source for how they differ from a car.
- [ ] Ended trips and names stay on the server. How long is right?
- [ ] Someone removed from a trip: the live channel only checks membership when
  it is joined or gets a new token, so a changed copy of Buds could keep
  listening until its token runs out. The cure is a new channel name after a
  removal: a database change that older apps must understand first.
- [ ] #186 (README and license) is still open.
- [ ] 16 branches from September look replaced by later work, but nobody has
  compared them. Check, then delete.
