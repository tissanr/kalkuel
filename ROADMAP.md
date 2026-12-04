# Roadmap: `kalkuel` on the command line and as a desktop app

**Status: done** (all steps merged into `dev`, released in v2026.12.04, installable with Homebrew from v2026.12.04.2 – see README). Next candidate: several documents like Numi (issue #48, still needs design decisions before it becomes a roadmap step).

When this roadmap started, Kalkül only ran in the browser: saving worked fully only in Chrome, and there was no way to calculate from a terminal.

Goal:

```bash
kalkuel "19.99 € * 3"        # €59.97
kalkuel budget.md            # the document with every result after its line
cat budget.md | kalkuel      # same, from stdin; --json for scripts
kalkuel                      # interactive: one line in, one result out
kalkuel open budget.md       # opens the file in the desktop app
```

…and a real macOS app (Tauri 2): its own window and Dock icon, native open/save, "Open with" for `.md` files. Its `.dmg` is attached to every GitHub release.

The engine does not change. The CLI and the app are thin shells around `packages/engine` and `apps/web`.

*Done earlier: exact decimal arithmetic (D0–D6, PRs #9–#23).*

## Overview

| Step | What | Model | Tested by | Status |
|---|---|---|---|---|
| A0 | Roadmap, CLI acceptance tests, CI toolchain | — | — | ✅ #25 |
| C1 | CLI: expressions, files, stdin, `--json` | Sonnet | `apps/cli/test` (`C1`) | ✅ |
| C2 | CLI: live exchange rates with a daily cache | Haiku | `apps/cli/test` (`C2`) | ✅ |
| C3 | CLI: interactive REPL | Sonnet | `apps/cli/test` (`C3`) | ✅ #40 |
| T1 | Desktop shell: Tauri wraps the web editor | **Opus** | `desktop:check` in `npm run ci` | ✅ #43 |
| T2 | Desktop e2e: tauri-driver + WebdriverIO | Sonnet | `test:desktop` in `npm run ci` | ✅ #45 (fixed by hand: #47) |
| T3 | Open a file at launch, save it back | Sonnet | desktop e2e | ✅ #46 |
| T4 | Native dialogs, "Open with", one window, `kalkuel open`; ask before unsaved text is replaced | Sonnet | desktop e2e + `apps/cli/test` (`T4`) + web e2e | ✅ #49 |
| T5 | Native menu, window title; macOS traffic lights in the toolbar | Haiku → Sonnet | desktop e2e | ✅ #50 (position fixed by hand: #52) |
| T6 | Desktop: code font and start position (found in the visual check of T1) | Sonnet | desktop e2e | ✅ #51 |
| R1 | Release builds with the release version, Homebrew tap | — (by hand) | `test:scripts`, local `brew install` | ✅ #54 |

**Model choice:** Haiku for small changes with a clear template, Sonnet for normal feature work, Opus for T1: a new toolchain (Rust, Tauri, Linux CI) where several things have to fit at once.

**Every step can run in the pipeline.** Steps with T are labelled `desktop`: the pipeline then installs Rust, the Tauri system libraries, `tauri-driver` and a virtual display (`.github/actions/desktop-toolchain`). A step is done when its tagged tests pass with the tag deleted, its "done when" holds and `npm run ci` is green. Workflow files can't be changed by the pipeline; everything it needs is already in place.

**Workflow changes reach the pipeline only after a release.** GitHub runs scheduled and manually started workflows from the default branch (`main`). A change to `roadmap.yml` that is merged into `dev` has no effect on the pipeline until the next release PR is merged into `main`. (The composite actions in `.github/actions` are loaded from the checked-out `dev`, so they take effect right away.)

## Design (as simple as possible)

- **`apps/cli`**: TypeScript, bundled with `rolldown` (already installed through Vite) into a single file `dist/kalkuel.mjs` with no runtime dependencies. `bin: kalkuel`, so `npm i -g ./apps/cli` or `npm link -w @kalkuel/cli` installs the command. No argument parser library: the options fit into one loop.
- **Results in the terminal** follow their source with ` → `: `rent + utilities → €1,530.00`, inline results right after the code span, errors as `→ ⚠ message`. Everything else is printed unchanged, so the output is still Markdown.
- **Exchange rates** like the web app: frankfurter.dev, cached once per day, approximate built-in rates as the last resort. Asked only when the input contains a currency.
- **`apps/desktop`**: Tauri 2. The frontend is the existing `apps/web` build; no second UI. The web app gets one small module `apps/web/src/files.ts` that uses Tauri's dialog/fs plugins when it runs inside Tauri, and the browser APIs otherwise. The browser version keeps working and keeps its Playwright tests.
- **Desktop tests** run the real app on Linux (WebKitGTK) through `tauri-driver` and WebdriverIO. The macOS build itself is only checked by the release job – and by a person looking at it (the traffic-light position in #52 was only visible on a Mac).

## Contracts

| | |
|---|---|
| `npm run ci` | typecheck → all unit tests → web e2e → (from T1) `desktop:check` → (from T2) `test:desktop`. CI and the pipeline gate run exactly this. |
| `npm test` | every workspace with a `test` script (`npm test --workspaces --if-present`) |
| `apps/cli/dist/kalkuel.mjs` | the built CLI; `apps/cli`'s `test` script builds it first |
| `KALKUEL_CACHE_DIR` | cache directory, default `$XDG_CACHE_HOME/kalkuel` or `~/.cache/kalkuel`; rates in `rates.json` as `{ rates, date, fetchedAt }` |
| `KALKUEL_RATES_URL` | rates URL, default `https://api.frankfurter.dev/v1/latest?base=EUR` |
| `KALKUEL_APP` | program `kalkuel open` starts; default: `open -a Kalkül` on macOS, `kalkuel-desktop` from `PATH` elsewhere |
| `npm run desktop:build` | Tauri release bundle; passes extra arguments on (`-- --target universal-apple-darwin`). Used by `release.yml`. |
| Release assets | `Kalkuel-<version>-universal.dmg`, `kalkuel-<version>.tar.gz` (`<version>` = tag without `v`); the Homebrew formula and cask point at them (`.github/scripts/homebrew.mjs`) |
| `apps/desktop/src-tauri` | the Rust side; `Cargo.lock` is committed |

## Steps

### C1 · CLI basics — Sonnet
- `apps/cli/src/main.ts` (+ small modules if it helps), build script `rolldown … --platform node --format esm` → `dist/kalkuel.mjs` with `#!/usr/bin/env node`. `test` script: `npm run build && vitest run`. Add `apps/cli` to `npm run typecheck`.
- Arguments: options anywhere (`--json`, `--locale en|de`, `--offline`, `--repl`, `--help`, `--version`); `-` or nothing = stdin; one argument ending in `.md`/`.markdown`/`.txt` = file; otherwise all arguments joined with spaces = expression.
- Expression: result to stdout, exit 0; error or "Not a calculation" to stderr, exit 1. Unknown option or missing file: exit 2.
- Document: print the input with results (see Design). Line errors do not change the exit code.
- `--json`: expression `{ "text" }` or `{ "error" }`; document `{ "lines": [{ "line", "text" | "error" | "inline": [{ "text" | "error" }] }], "vars": { name: text } }`, lines 1-based, only lines with a result.
- C1 does not fetch rates yet: it always uses the engine's built-in rates (`--offline` is accepted and changes nothing yet).
- README: install and usage. SPEC.md: new section "Command line".
- **Done when:** all `C1` tags are deleted and `npm run ci` is green.

### C2 · Exchange rates — Haiku
- Load rates before evaluating, only if the input mentions a currency (a code from `currencyCodes()` or a currency symbol).
- Order: today's cache → fetch `KALKUEL_RATES_URL` (5 s timeout) and write the cache → older cache → built-in rates with a note on stderr: `Exchange rates: approximate (offline)`.
- `--offline`: cache if present, otherwise built-in rates; never fetch.
- **Done when:** all `C2` tags are deleted and `npm run ci` is green.

### C3 · Interactive REPL — Sonnet
- Starts with `--repl`, or with no arguments when stdin is a terminal (`process.stdin.isTTY`). Otherwise no arguments still means "document from stdin".
- Each line is appended to an in-memory document; the result of that line is printed (`⚠ message` for errors, nothing for prose). So variables, `prev` and `sum` work as in the editor.
- `:clear` empties the document, `:quit` or Ctrl-D ends. Prompt `> ` and line editing (Node `readline`) only on a terminal.
- **Done when:** all `C3` tags are deleted and `npm run ci` is green.

### T1 · Desktop shell — Opus · `desktop`
- `apps/desktop` with `@tauri-apps/cli` and `src-tauri` (Tauri 2): window "Kalkül", 1100×800, frontend = `apps/web` (`beforeBuildCommand` builds it, `frontendDist` → `../../web/dist`, dev URL → the Vite dev server). Bundle id `io.kalkuel.app`, product name `Kalkül`, binary `kalkuel-desktop`, icons generated with `tauri icon`.
- CSP allows `https://api.frankfurter.dev` (exchange rates).
- Scripts: `desktop:dev`, `desktop:build` (passes arguments on), `desktop:check` = `cargo fmt --check && cargo clippy -- -D warnings && cargo test`, all from the root. Add `desktop:check` to `npm run ci`.
- README: how to run and build the app.
- **Done when:** `npm run ci` (now including `desktop:check`) is green in the pipeline and `npm run desktop:build -- --no-bundle` succeeds on Linux.

### T2 · Desktop e2e — Sonnet · `desktop`
- `apps/desktop/e2e` with WebdriverIO + `tauri-driver` (Tauri's documented setup). The test builds the app in debug mode once (`tauri build --debug --no-bundle`) and starts it per test with a clean data directory.
- First tests: the editor shows `€59.97` for `19.99 € * 3`; prose gets no result; theme toggle works.
- Root script `test:desktop`; add it to `npm run ci`. If `tauri-driver` or `DISPLAY` is missing (e.g. on a Mac), it prints why and exits 0, so `npm run ci` still works locally; in CI both are always present.
- **Done when:** the desktop e2e tests pass in CI and `npm run ci` is green.

### T3 · Open at launch, save back — Sonnet · `desktop`
- `apps/web/src/files.ts`: `openFile`, `saveFile`, `saveFileAs`, `onOpenRequest`. In Tauri via `@tauri-apps/plugin-fs`/`-dialog` (permissions in `capabilities/`), in the browser as today. `main.ts` uses only this module.
- `kalkuel-desktop path/to/file.md` opens the file (read in Rust from `argv`, sent to the window). The file name shows in the toolbar; ⌘S/Ctrl+S writes back to the same file without a dialog.
- Desktop e2e: start with a temp file → its results show; type a line, Ctrl+S → the file on disk contains it.
- Web e2e stays green (browser path unchanged).
- **Done when:** the new desktop e2e tests pass and `npm run ci` is green.

### T4 · Dialogs, "Open with", one window, `kalkuel open` — Sonnet · `desktop`
- Open… / Save as… use the native dialogs in Tauri.
- `tauri-plugin-single-instance`: starting the app again with a file opens it in the running window. macOS "Open with"/double-click: file association for `.md` and `RunEvent::Opened`.
- `kalkuel open <file>`: absolute path, start `KALKUEL_APP` (see Contracts) detached, exit 0; missing file: exit 2.
- Desktop e2e: second start with another file → the first window shows it.
- **Done when:** all `T4` tags are deleted, the new desktop e2e test passes and `npm run ci` is green.

### T5 · Menu and title — Haiku · `desktop`
- Native menu: File (New, Open…, Save, Save as…, Quit), Edit (standard), View (Preview, Results, Theme). Items call the same functions as the toolbar.
- Window title `name.md – Kalkül`, with `•` when there are unsaved changes.
- Desktop e2e: the title follows file name and unsaved state.
- **Done when:** the new desktop e2e test passes and `npm run ci` is green.

## Tests

| Level | Where | What | Runs |
|---|---|---|---|
| Engine | `packages/engine/test/*.test.ts` | document in → displayed text out | `npm test` |
| CLI | `apps/cli/test/cli.test.ts` | the built `kalkuel` as a real process: arguments, stdin, files, exit codes, rates from a local test server | `npm test` |
| Web e2e (Playwright) | `apps/web/e2e/*.spec.ts` | the editor in Chromium | `npm run test:e2e` |
| Desktop e2e (from T2) | `apps/desktop/e2e` | the real app via `tauri-driver` on Linux | `npm run test:desktop` |
| Everything | `.github/workflows/ci.yml`, pipeline gate | all of the above | `npm run ci` |

The CLI acceptance tests were written before the CLI and carry the tag of the step that makes them pass (`step('C1')`). They run as "expected to fail" (`it.fails`). As soon as a step works, its tests turn red until the tag is deleted. They were checked against a throwaway prototype, so all of them can pass together. Desktop steps write their own e2e tests, because the harness only exists from T2.

## Not part of this roadmap

Code signing with an Apple Developer ID and notarization (the app is only ad-hoc signed), Windows/Linux packages, auto-update, a sidebar with a folder of files, export to HTML/PDF.
