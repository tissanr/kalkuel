# AGENTS.md

See README.md, SPEC.md (behavior), ROADMAP.md (current work; finished roadmaps in `docs/roadmaps/`), CHANGELOG.md (what was built when, and in which release).

- `npm run ci` must pass. Never weaken, skip or delete tests to get there.
- Calculation logic lives in `packages/engine` (no DOM); `apps/web` only renders.
- Values are `Decimal` (`num.ts`), never JS floats.
- Behavior changes need a test and a SPEC.md update.
- PRs go into `dev`, not `main`.
- Workflow files (`.github/workflows`) are changed by hand, in their own PR. Changes to `roadmap.yml` take effect only after the next release to `main`: GitHub runs scheduled and manually started workflows from the default branch. (Composite actions in `.github/actions` are loaded from `dev` and take effect right away.)

## Visual check (every UI change, every agent)

Tests that pass do not prove the UI looks right. For every change that can affect what the app looks like (`apps/web`, CSS, editor decorations, the desktop app):

1. Run `npm run test:e2e`. It writes screenshots of the main views to `apps/web/shots/` (light, dark, without Live Preview, a `calc` block with the cursor outside and inside).
2. **Open and look at those images yourself** before you push. If your change shows something the views don't cover, add a view to `apps/web/e2e/visual.spec.ts`.
3. Check what the user would see, not just that nothing crashed: hidden/visible Markdown syntax, alignment of the result column, both themes.
4. Write down what you looked at in the PR description (e.g. "Looked at: fences, sample-light, sample-dark").
5. **Desktop app:** the pipeline runs on Linux and cannot see the macOS window (title bar, traffic lights, fonts). For macOS-only looks, use the web view `desktop-mac` in `visual.spec.ts` and say in the PR that it still needs a look on a Mac. On a Mac: `npm run desktop:build -- --no-bundle`, start `apps/desktop/src-tauri/target/release/kalkuel-desktop`, and take a screenshot of the window.

How it is tested automatically:
- **How the editor shows Markdown:** `apps/web/e2e/markdown.spec.ts`. It checks which syntax is hidden or shown depending on where the cursor is. If your change alters what is shown, add a test there.
- **Screenshot comparison:** CI on Linux compares the screenshots with `apps/web/e2e/__screenshots__/`. On macOS/Windows the comparison is skipped, because fonts render differently.
- **After an intended visual change:** the reference images must be updated.
  - On Linux (the roadmap pipeline): run `cd apps/web && npx playwright test visual --update-snapshots=all` and commit the images.
  - Elsewhere: add the label `update-screenshots` to the PR, and the workflow commits them.
  - In both cases, look at the new images before merging.

## Changelog (every PR, every agent, same way)

Every PR adds **one new file** `changelog.d/<YYYY-MM-DD>-<short-name>.md` (today's date, e.g. `changelog.d/2026-12-03-c1-cli.md`) with one line per notable change:

```
- 2026-12-03 · cli · kalkuel evaluates expressions, files and stdin
```

- Format exactly `- YYYY-MM-DD · area · what changed`: today's date, then an area from `engine`, `web`, `cli`, `desktop`, `ci`, `pipeline`, `docs`, then one short line in English saying what changed for the user or the project.
- Never edit `CHANGELOG.md` and never edit other PRs' files in `changelog.d/`. The PR number is added automatically at release time, and the release workflow moves the entries into `CHANGELOG.md` under the release that ships them.
- Check before pushing: `npm run changelog:check`. CI fails a PR without a valid new entry (exception: label `no-changelog`, for changes nobody would ever look up).
