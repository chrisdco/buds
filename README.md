<p align="center">
  <img src="assets/images/icon.png" width="88" alt="Buds icon" />
</p>

<h1 align="center">Buds</h1>

<p align="center">
  Live maps for small groups. Share a link, see your buds move on one map,
  and it's gone when the trip ends.
</p>

<p align="center">
  <a href="https://github.com/chrisdco/buds/actions/workflows/ci.yml"><img src="https://github.com/chrisdco/buds/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <img src="https://img.shields.io/badge/status-prototype-orange" alt="Status: prototype">
  <img src="https://img.shields.io/badge/platform-Android-3DDC84" alt="Platform: Android">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0-blue" alt="License: AGPL-3.0"></a>
</p>

> **Prototype.** Buds is early and changes often. Android only for now.

## What it does

- **Meet up:** everyone heads to one place and sees who's closest.
- **Convoy:** follow a leader and get a nudge when someone falls behind.
- **Share live:** send a link; friends without the app can watch in a browser.
- **Forgets:** no accounts, no location history. Positions are wiped soon after the trip ends.

## Run it locally

You need Node (LTS), Docker and Android Studio. Buds uses native modules, so Expo Go won't work.

```bash
git clone https://github.com/chrisdco/buds && cd buds
npm install
npx supabase start && npx supabase db reset   # local backend
cp .env.example .env                           # URL + anon key from `supabase start`
npx expo run:android                           # build and install on a device or emulator
```

On a phone, use your laptop's LAN IP in `.env`, not `localhost`.
Full setup, hosted Supabase, EAS builds and how it works: [docs/setup.md](docs/setup.md).

## Built with

Expo · React Native · MapLibre + OpenFreeMap · Supabase (Postgres, Realtime, anonymous auth)

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[AGPL-3.0](LICENSE) © 2026 the Buds authors
