# Buds: rules for working here

Start with [docs/HANDOFF.md](docs/HANDOFF.md): where things stand, what is
open, and how to test without a phone. Ideas and their order are in
[docs/competitors.md](docs/competitors.md).

## Do without asking

- Work on a branch, run every check, start the virtual phone, fix what it
  finds, and push.
- Open a pull request when the owner asked for the work and the checks pass.
- Write down what you learned in the doc it belongs to, in the same change.

## Only the owner

- **Merging.** A merge to `main` updates the testers' phones and the website.
- The live database, a new APK, app stores, anything paid.
- Ticking a line in [docs/phone-checks.md](docs/phone-checks.md): only
  someone who held the phone can.

## Always

- No AI lines in commits or pull requests (no Co-Authored-By, no
  "Generated with").
- A native change bumps `version` in `app.json`
  ([docs/releases.md](docs/releases.md)).
- Never show a guess as a fact: old positions say how old they are, and
  "home safe" needs the server's arrival mark.
- Say what was not tested. The virtual phone is not a phone.
- Plain, short English, in the app and in the docs.

## Checks

```bash
npm run typecheck
npx oxlint
npx jest --shard=1/2 & npx jest --shard=2/2 & wait
```

Something that moves, needs two people, or can lose its connection: also the
virtual drive ([docs/e2e.md](docs/e2e.md)).
