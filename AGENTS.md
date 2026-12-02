# AGENTS.md

See README.md, SPEC.md (behavior), ROADMAP.md (current work), CHANGELOG.md (what was built when, and in which release).

- `npm run ci` must pass. Never weaken, skip or delete tests to get there.
- Calculation logic lives in `packages/engine` (no DOM); `apps/web` only renders.
- Values are `Decimal` (`num.ts`), never JS floats.
- Behavior changes need a test and a SPEC.md update.
- PRs go into `dev`, not `main`.

## Changelog (every PR, every agent, same way)

Every PR adds **one new file** `changelog.d/<YYYY-MM-DD>-<short-name>.md` (today's date, e.g. `changelog.d/2026-12-03-c1-cli.md`) with one line per notable change:

```
- 2026-12-03 · cli · kalkuel evaluates expressions, files and stdin
```

- Format exactly `- YYYY-MM-DD · area · what changed`: today's date, then an area from `engine`, `web`, `cli`, `desktop`, `ci`, `pipeline`, `docs`, then one short line in English saying what changed for the user or the project.
- Never edit `CHANGELOG.md` and never edit other PRs' files in `changelog.d/`. The PR number is added automatically at release time, and the release workflow moves the entries into `CHANGELOG.md` under the release that ships them.
- Check before pushing: `npm run changelog:check`. CI fails a PR without a valid new entry (exception: label `no-changelog`, for changes nobody would ever look up).
