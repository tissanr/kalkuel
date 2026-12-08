# Roadmap: Focus – a hideable toolbar, a settings page, a command palette, a movable documents folder

Kalkül's toolbar is always visible. For a clean look it should be able to step back, and everything it offers should stay reachable from the keyboard (decisions from 2026-12-08):

- **Toolbar modes:** *Always* (as today), *Reveal* (hidden while you write; fades in when the mouse moves), *Off* (gone; work with shortcuts, the menu, the settings page and the command palette).
- **Only the toolbar.** The tab bar, the status bar and the minimap keep their own settings and are not affected by the toolbar mode.
- **macOS app:** the traffic lights (they sit in the toolbar) fade out and in together with the toolbar.
- **Settings page** with `⌘,` / `Ctrl+,`: everything from the Appearance popover, plus the toolbar mode and the other view switches.
- **Shortcut** `⌘⇧B` / `Ctrl+⇧B` shows or hides the toolbar right away.
- **Command palette** with `⌘K` / `Ctrl+K`: a search field for every command.
- **Documents folder in the settings** (desktop): see where it is, put it somewhere else (e.g. into Dropbox or iCloud Drive), and take the existing documents along. Today there is only File → Choose Documents Folder…, which switches the folder but leaves the documents behind.

Earlier roadmaps: [exact decimal arithmetic](CHANGELOG.md) (D0–D6), [`kalkuel` CLI and desktop app](docs/roadmaps/2026-12-app-cli.md) (C1–C3, T1–T6), [Workspace](docs/roadmaps/2026-12-workspace.md) (W1–W3), [Appearance](docs/roadmaps/2026-12-appearance.md) (A1–A5).

## Overview

| Step | What | Model | Tested by | Status |
|---|---|---|---|---|
| F1 | Settings page (`⌘,`), one list of commands behind toolbar, menu and shortcuts | Sonnet | web e2e + visual views | |
| F2 | Toolbar modes Always / Reveal / Off, `⌘⇧B`, traffic lights on macOS | Sonnet | web e2e + visual views, desktop e2e, Rust unit tests | |
| F3 | Command palette (`⌘K`) | Sonnet | web e2e + visual views | |
| F4 | Documents folder in the settings: show, change, move the documents along (e.g. into Dropbox) | **Opus** | Rust unit tests, desktop e2e, web e2e | |

**Model choice:** Sonnet for F1–F3: UI work on top of what exists, nothing touches the user's documents. Opus for F4, because it moves the user's files: a mistake there loses data.

Every step runs in the pipeline (label `desktop`: each changes the native menu). A step is done when its "done when" holds and `npm run ci` is green. Workflow files can't be changed by the pipeline.

## Design (as simple as possible)

- **One command list** `apps/web/src/commands.ts`: `{ id, title, shortcut?, run(), enabled?(), checked?() }` for everything the toolbar, the native menu and the shortcuts do today (New Tab, Open…, Save, Example, Preview, Results, Minimap, Appearance, Settings, Bigger/Smaller, Next Theme, Close Tab, …). The toolbar buttons, the menu events (`onMenuCommand`), the keyboard handler and the palette all call `run(id)`. No behaviour changes when this is introduced (F1); it is what makes the palette (F3) and a toolbar-less app possible.
- **The settings page is part of the page**, not a native window: a full-window panel over the editor (same in browser and app), closed with Escape, `⌘,` again or a × button. It reuses the controls of the Appearance popover (one render function for both), so they can't drift apart.
- **Settings stay page settings:** the toolbar mode is a new field `toolbar: 'always' | 'reveal' | 'off'` in `localStorage` `kalkuel:appearance`. Missing → `always`.
- **Reveal keeps the space.** In *Reveal* the toolbar's row stays (same height, same background as today's bar), only its contents fade. So nothing below it jumps when it appears, and the tabs stay clickable. In *Off* the row is gone and the tab bar is at the top of the window.
- **No new UI framework.** Plain DOM + CSS like the toolbar.

## Contracts

| | |
|---|---|
| Toolbar modes | `always`: as today. `reveal`: contents hidden (`opacity 0`, not focusable, `pointer-events: none`) while you type; a mouse move anywhere in the window fades them in (150 ms); they fade out 1.5 s after the last mouse move, or right away on typing, unless the pointer is over the toolbar, a control in it has focus, or a popover/menu from it is open. `off`: no toolbar row at all. |
| `⌘⇧B` / `Ctrl+⇧B` | In `reveal`/`off`: shows the toolbar fully until the next `⌘⇧B` or 1.5 s after the pointer leaves it. In `always`: does nothing but say "Toolbar is always shown" in the status bar for 2 s. View menu: **Toolbar** submenu with Always / Reveal / Off (checked) and **Show Toolbar** (`⌘⇧B`). |
| macOS traffic lights | follow the toolbar contents: hidden when they are hidden, shown when they are shown. A Tauri command `set_traffic_lights(visible: bool)` (macOS: `standardWindowButton` close/miniaturize/zoom `setHidden`; other systems: no-op). In `off`, the tab bar's empty area moves the window (`data-tauri-drag-region`), and the traffic lights show while the pointer is in the top 40 px. |
| Settings page | `⌘,`/`Ctrl+,` (also in the native menu: macOS app menu **Settings…**, elsewhere **File → Settings…**; in the command palette). Sections: **Appearance** (mode, theme, accent, font, size, spacing, own themes – the popover's controls), **View** (toolbar mode, Live Preview, Results, Minimap), **Keyboard** (a read-only list of all shortcuts from `commands.ts`). Changes apply right away. |
| Command palette | `⌘K`/`Ctrl+K` and in the View menu. A centred box with a search field and the matching commands (title + shortcut), fuzzy match on the title, ↑/↓ + Enter, Escape closes. Toggles show their state (✓). Also lists themes as "Theme: <name>" and open tabs as "Go to: <name>". Recently used commands come first. |
| Documents section | Settings page, desktop only: the folder's path (click → Show in Finder / file manager), **Change…** (native folder dialog), and a line on what happens. Browser: "Documents are stored in this browser" and no controls. File → Choose Documents Folder… does the same as Change…. |
| Changing the folder | After the dialog: refuse a folder inside the current one or containing it, and say why. Otherwise ask (native dialog): **Move N documents to "<new>"** / **Leave them where they are** / **Cancel**. A folder that already has `.md` files is fine (e.g. the same Dropbox folder on a second Mac): its files show up as documents; the dialog says how many are already there. |
| Moving | Rust `docs_move_to(new)`: every `.md` directly in the old folder and the `Themes` folder. Same volume → `rename`. Otherwise copy (temporary file + rename, like every write), read back and compare, only then delete the original. Never overwrite: a name that exists at the target gets ` 2`, ` 3` … (themes too). Stops at the first error; files moved so far stay moved and are used from their new place, the rest stays in the old folder and keeps working; the page shows which files were not moved and why. Afterwards open tabs, recently closed tabs, Open Recent, names set by hand and the active tab point to the new paths (`workspace.json`). Pending edits are saved before moving starts. |
| Test hooks | `KALKUEL_DOCS_DIR` sets the folder at start (as before) but no longer blocks Change…. `KALKUEL_PICK_FOLDER` (tests only): the folder dialog returns this path instead of opening; `KALKUEL_MOVE_ANSWER` = `move`/`leave`/`cancel` answers the move dialog. |
| Browser | `⌘,` and `⌘K` may be taken by the browser in some cases; the page calls `preventDefault()` and the palette and settings are also in the palette/toolbar. With the toolbar `off`, `⌘K` and `⌘⇧B` always work, so nobody is locked out. |

## Steps

### F1 · Settings page and command list — Sonnet · `desktop`
- `commands.ts` (see Design). Move the toolbar, menu and keyboard handling onto it **without changing behaviour**: every existing test must still pass unchanged.
- The settings page (see Contracts): Appearance, View, Keyboard. The Appearance popover and the settings page use the same render function for the shared controls.
- `⌘,`/`Ctrl+,`; native menu: macOS app menu **Settings…** (between About and Services), elsewhere **File → Settings…**.
- Tests: web e2e — `⌘,` opens the settings page, Escape and `⌘,` close it; a change there (theme, Results off) applies right away and survives a reload, and the popover shows the same state; the Keyboard list contains every command with a shortcut from `commands.ts`; all existing tests unchanged.
- Visual views: `settings-light`, `settings-dark`, `settings-narrow` (390 px). Look at them.
- SPEC.md (settings page, menu) and README (one line).
- **Done when:** the tests and views above exist and pass, and `npm run ci` is green.

### F2 · Toolbar modes — Sonnet · `desktop`
- The modes, `⌘⇧B`, the View menu entries and the setting on the settings page (see Contracts). Tab bar, status bar and minimap are not touched by any of this.
- macOS: `set_traffic_lights` in Rust and the drag region in `off`. Check that `.desktop-mac` looks right in all three modes (traffic lights hidden with the contents, nothing overlaps the tabs).
- Tests:
  - Web e2e: `reveal` — contents hidden after typing, a mouse move fades them in, they fade out again after 1.5 s without moving, they stay while the pointer is over the toolbar or the Open dropdown is open; the editor and tab bar don't move when the toolbar appears (same `boundingBox` before and after); `off` — no toolbar, tab bar at the top, `⌘⇧B` shows it, `⌘K` and `⌘,` still work; the mode survives a reload; tab bar, status bar and minimap keep their own settings in every mode.
  - Rust unit test: `set_traffic_lights` exists and is a no-op off macOS.
  - Desktop e2e: switching the mode in the settings page changes the toolbar; the app can be quit with `⌘Q`/`Ctrl+Q` in `off`.
- Visual views: `toolbar-reveal-hidden`, `toolbar-reveal-shown`, `toolbar-off`, `toolbar-off-desktop-mac`. Look at them; say in the PR that the macOS window still needs a look on a Mac.
- SPEC.md and README.
- **Done when:** the tests and views above exist and pass, and `npm run ci` is green.

### F3 · Command palette — Sonnet · `desktop`
- The palette (see Contracts), fed by `commands.ts`, plus themes and open tabs.
- View menu **Command Palette…** (`⌘K`).
- Tests: web e2e — `⌘K` opens it with focus in the search field; typing "prev" finds Live Preview, Enter toggles it and closes the palette; ↑/↓ move the selection; "theme nord" switches the theme; "go to" lists open tabs and switches; Escape closes and returns focus to the editor; recently used commands come first after a reload; works with the toolbar `off`.
- Visual views: `palette-light`, `palette-dark`, `palette-filtered`. Look at them.
- SPEC.md and README (shortcuts list).
- **Done when:** the tests and views above exist and pass, and `npm run ci` is green.

### F4 · Documents folder in the settings — Opus · `desktop`
- The Documents section on the settings page and the change/move flow (see Contracts). File → Choose Documents Folder… uses the same flow.
- Rust: `docs_move_to` with the rules above, and the `workspace.json` update. Keep it in `docs.rs` next to the path check and the safe write.
- Data safety first: no file is ever overwritten or deleted before its copy has been read back; a crash in the middle leaves every document readable in the old or the new folder (at worst twice).
- Tests:
  - Rust unit tests: move within a volume (rename) and with the copy path forced; name conflicts at the target get ` 2` and nothing is overwritten; `Themes` moves along; an error in the middle (unwritable target file) stops, keeps the rest in the old folder and loses nothing; `workspace.json` paths (tabs, closed, recent, manual names, active) are updated; a folder inside the current one / containing it is refused; Leave keeps the old files where they are and still opens tabs from them.
  - Desktop e2e (with `KALKUEL_DOCS_DIR`, `KALKUEL_PICK_FOLDER`, `KALKUEL_MOVE_ANSWER`): Move → the files are in the new folder, gone from the old one, the open tabs show them and an edit is written to the new path; Leave → new documents go to the new folder, old tabs still save to the old place; Cancel → nothing changes; after a restart the new folder is used.
  - Web e2e: the browser settings page shows the "stored in this browser" line and no folder controls.
- Visual views: `settings-documents-desktop` (the section with a long path), `settings-documents-browser`. Look at them.
- SPEC.md ("5. Files & export": changing and moving the folder; Dropbox/iCloud as an example) and README (where documents live, how to move them).
- **Done when:** the tests and views above exist and pass, and `npm run ci` is green.

## Tests

| Level | Where | What | Runs |
|---|---|---|---|
| Engine | `packages/engine/test/*.test.ts` | unchanged | `npm test` |
| Rust | `apps/desktop/src-tauri` (`cargo test`) | `set_traffic_lights`, moving the documents folder | `npm run desktop:check` |
| Web e2e (Playwright) | `apps/web/e2e/*.spec.ts` | settings page, toolbar modes, palette; visual views in `visual.spec.ts` | `npm run test:e2e` |
| Desktop e2e | `apps/desktop/e2e/run.mjs` | toolbar mode in the real app, quit in `off`, changing and moving the documents folder | `npm run test:desktop` |
| Everything | `.github/workflows/ci.yml`, pipeline gate | all of the above | `npm run ci` |

New visual views need reference images: on Linux (the pipeline) with `--update-snapshots=all`, elsewhere with the `update-screenshots` label (AGENTS.md).

## Not part of this roadmap

Custom shortcuts, hiding the tab bar or status bar, a full-screen/zen mode with a narrower text column, a native (non-web) settings window, settings sync between devices, syncing documents ourselves (Dropbox/iCloud do that with the folder), a folder per browser profile.
