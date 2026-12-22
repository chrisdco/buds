# Contributing to Buds

Thanks for helping. Buds is a prototype, so things move fast and plans change.

## Before you start

- Look for an open issue, or open one describing what you'd like to change.
  For anything bigger than a small fix, agree the approach in the issue first.
- Setup is in [docs/setup.md](docs/setup.md). A local Supabase stack
  (`npx supabase start`) is enough for most work.

## Making a change

1. Fork the repo and create a branch from `main`.
2. Keep the pull request focused on one thing.
3. Run the checks before you open it:

   ```bash
   npm test
   npx tsc --noEmit
   npm run lint
   ```

4. Database changes go in a new file under `supabase/migrations/`, with a case
   in `supabase/tests/smoke.sql`. Regenerate `src/types/supabase.ts` if the
   schema changes.
5. Describe what changed and how you checked it in the pull request.

## Privacy

Buds handles live location. Don't add anything that stores location history,
sends location to a third party, or identifies people beyond the anonymous
session, without discussing it in an issue first.

## License of contributions

Buds is licensed under the [AGPL-3.0](LICENSE). By opening a pull request, you
agree that your contribution is licensed under the AGPL-3.0, and that the
project maintainer may also relicense it, including under other terms, as part
of Buds.
