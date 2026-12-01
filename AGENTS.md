# AGENTS.md

See README.md, SPEC.md (behavior), ROADMAP.md (current work).

- `npm run ci` must pass. Never weaken, skip or delete tests to get there.
- Calculation logic lives in `packages/engine` (no DOM); `apps/web` only renders.
- Values are `Decimal` (`num.ts`), never JS floats.
- Behavior changes need a test and a SPEC.md update.
- PRs go into `dev`, not `main`.
