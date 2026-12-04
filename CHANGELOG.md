# Changelog

What was built when and where, and which release shipped it. Newest first.
Format: `- date built · area · what (#PR)`. Not yet released: the files in `changelog.d/`.
How to add an entry: AGENTS.md.

## v2026.12.04.2 · 2026-12-04

- 2026-12-04 · ci · Releases attach the macOS app and the CLI and update the Homebrew tap (`brew install --cask tissanr/tap/kalkuel`, `brew install tissanr/tap/kalkuel`); app and CLI carry the release version (#54)

## v2026.12.04 · 2026-12-04

- 2026-12-04 · desktop · macOS: traffic lights centred in the toolbar, with room before the logo (#52)
- 2026-12-03 · desktop · Desktop e2e waits until tauri-driver is listening instead of a fixed pause, and no longer retries failed tests (#47)
- 2026-12-03 · desktop · Kalkül runs as a desktop app (Tauri 2 around the web editor); `npm run desktop:dev`, `desktop:build`, `desktop:check` (#43)
- 2026-12-03 · desktop · Desktop e2e tests run the real app through tauri-driver and WebdriverIO (`npm run test:desktop`, part of `npm run ci`) (#45)
- 2026-12-03 · desktop · kalkuel-desktop file.md opens the file, Ctrl/⌘S saves it back (#46)
- 2026-12-03 · cli · `kalkuel open <file>` starts the desktop app with a file (#49)
- 2026-12-03 · desktop · native Open/Save dialogs, single window for second starts and "Open with", `.md` file association (#49)
- 2026-12-03 · web · asks Save / Don't Save / Cancel before unsaved text is replaced or the window closes; the unsaved state survives restarts (#49)
- 2026-12-03 · desktop · native File/Edit/View menu, window title `name.md – Kalkül` with • for unsaved changes, and on macOS the traffic lights inside the toolbar (#50)
- 2026-12-03 · desktop · Code font is JetBrains Mono in the desktop window; the editor starts at the top (#51)
- 2026-12-03 · ci · Desktop toolchain works on Ubuntu 26.04 runners and is checked by its own workflow (#42)

## v2026.12.03 · 2026-12-03

- 2026-12-03 · cli · kalkuel evaluates expressions, files and stdin, with --json and --locale (#38)
- 2026-12-03 · cli · exchange rates are fetched once a day when the input mentions a currency, cached, and --offline never fetches (#39)
- 2026-12-03 · cli · kalkuel --repl starts an interactive session with variables, prev and sum across lines (#40)
- 2026-12-02 · pipeline · Changelog: one entry per PR in changelog.d, checked by CI and the pipeline, collected into CHANGELOG.md at release (#27)
- 2026-12-02 · docs · CLAUDE.md loads AGENTS.md, so every agent follows the same rules (#27)
- 2026-12-02 · ci · CI runs `npm run ci`; Rust/Tauri toolchain for desktop steps; macOS .dmg attached to releases (#25)
- 2026-12-02 · engine · English error message for a missing ")" (#24)
- 2026-12-02 · pipeline · Claude runs on its own machine without GitHub write access; a separate job applies its checked patch and merges (#36)
- 2026-12-02 · docs · Roadmap for the kalkuel CLI (C1–C3) and the Tauri desktop app (T1–T5) (#26)
- 2026-12-02 · cli · Acceptance tests for the kalkuel command, written before the CLI (#26)
- 2026-12-02 · web · Live Preview hides ```calc fences outside the block and shows a small "calc" label instead (#37)
- 2026-12-02 · ci · Screenshot tests and Markdown display tests; every e2e run saves screenshots to look at, label update-screenshots refreshes the reference images (#37)
- 2026-12-02 · docs · AGENTS.md: every UI change needs a visual check of the screenshots before the PR (#37)
- 2026-12-01 · engine · D5 · Cleanup: float workarounds removed (#22)
- 2026-12-01 · engine · D6 · Performance guard for 1,000 lines (#23)

## v2026.12.01.2 · 2026-12-01

- 2026-12-01 · pipeline · Pipeline may delete its own scratch files (#20)

## v2026.12.01 · 2026-12-01

- 2026-12-01 · web · Editor redesign: ledger result column, new toolbar, bundled fonts (#14)
- 2026-12-01 · docs · Minimal AGENTS.md for coding agents (#19)
- 2026-11-28 · engine · D4 · Exchange rates as exact decimals (#17)
- 2026-11-28 · engine · D3 · Exact display: decimals formatted without loss (#16)

## v2026.11.27 · 2026-11-27

- 2026-11-27 · pipeline · Pipeline runs on its own until done, blocked or at the usage limit (#11)
- 2026-11-27 · ci · Ignore the local Vercel link folder (#13)
- 2026-11-26 · engine · D2 · Core switch: all values are Decimal (#12)
- 2026-11-25 · pipeline · Pipeline merges into dev; weekly release PR dev → main (#10)
- 2026-11-25 · engine · D1 · num.ts with decimal.js (#9)
- 2026-11-25 · pipeline · Pipeline on the Claude Pro token, stops at 75 % usage (#8)
- 2026-11-24 · docs · Decimal roadmap, e2e tests and CI, English translation (#1)
- 2026-11-24 · web · Prototype: Markdown editor that calculates (engine + web editor)
