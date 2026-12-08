# Roadmap (done): Workspace – several documents in tabs, saved automatically

**Status: done** (all steps merged into `dev` on 2026-12-04, tested on a Mac; issue #48 closed). Followed by the [Appearance roadmap](2026-12-appearance.md).

Today Kalkül has one document. New, Open and Example replace it, and T4 asks before unsaved text is lost. Numi works differently: every note is kept, nothing has to be saved. This roadmap brings that to Kalkül (issue #48, decisions from 2026-12-04):

- **Documents are files in a visible folder**, by default `~/Documents/Kalkül/`, one `.md` file per document. They can be used with Finder, Git or iCloud.
- **Tabs** switch between open documents. Closing a tab only closes it; the file stays.
- **Everything saves itself**, shortly after each change. That includes files opened from elsewhere, which are saved at their own place. The "unsaved changes" dialog from T4 goes away, because nothing can be lost any more.
- **File names follow the first heading** (`Einkauf.md`) until the user names the file by hand. Files from elsewhere are never renamed automatically.
- **The browser gets the same**, with the documents in the browser's storage (IndexedDB) instead of a folder.

Earlier roadmaps: [exact decimal arithmetic](../../CHANGELOG.md) (D0–D6), [`kalkuel` CLI and desktop app](2026-12-app-cli.md) (C1–C3, T1–T6).

## Overview

| Step | What | Model | Tested by | Status |
|---|---|---|---|---|
| W1 | Storage and autosave: documents folder / IndexedDB, names from the heading, migration of today's document | **Opus** | Rust unit tests, web e2e, desktop e2e | ✅ #62 |
| W2 | Tabs: tab bar, new/close/switch/reopen, tabs come back after a restart | Sonnet | web e2e + visual views, desktop e2e | ✅ #63 |
| W3 | Files from elsewhere as tabs, rename, move to trash, Open Recent, changes on disk | Sonnet | web e2e, desktop e2e, Rust unit tests | ✅ #64 |

**Model choice:** Opus for W1, because it decides where the user's text lives (folder, IndexedDB, migration, safe writes) and a mistake there loses data. Sonnet for W2 and W3: normal feature work on top of W1.

Every step runs in the pipeline (label `desktop`: Rust, Tauri libraries, tauri-driver, display). A step is done when its "done when" holds and `npm run ci` is green. Workflow files can't be changed by the pipeline.

## Design (as simple as possible)

- **One store interface** in `apps/web/src/store.ts`, two implementations: desktop (Tauri commands in Rust that work on the documents folder) and browser (IndexedDB). `main.ts` and the tab UI use only the interface. `files.ts` keeps the native dialogs and "Open with"/launch handling.
- **Rust owns the file system.** The web side never sends arbitrary paths to write. Rust accepts a path only if it is inside the documents folder or was opened by the user (dialog, launch argument, second start, "Open with", Open Recent). Today's `read_file`/`write_file` commands are replaced by store commands with that check.
- **Writes are safe:** write to a temporary file in the same folder, then rename it over the old one. A failed write never leaves a half-written document.
- **Editor state per tab:** each tab keeps its own CodeMirror `EditorState` in memory (own undo history, cursor, scroll). Switching tabs swaps the state of the one `EditorView`.
- **No new UI framework.** The tab bar is plain DOM + CSS like the toolbar.

## Contracts

| | |
|---|---|
| Documents folder | default `~/Documents/Kalkül` (Linux: `$XDG_DOCUMENTS_DIR/Kalkül`, else `~/Documents/Kalkül`), created on first start. `KALKUEL_DOCS_DIR` overrides it (tests use this). From W3 it can be changed in the File menu. |
| Desktop state | `workspace.json` in the app data dir: open tabs (paths), active tab, recently closed tabs, names set by hand, Open Recent, chosen folder. Small, rewritten safely like documents. |
| Browser storage | IndexedDB database `kalkuel`: store `docs` (`id`, `name`, `text`, `modified`, `pinned`), store `state` (tabs, active, closed, recent). |
| Store interface | `apps/web/src/store.ts`: `list()`, `create(text?)`, `read(id)`, `write(id, text)`, `rename(id, name)`, `trash(id)`, `state()`/`saveState()`. A document is `{ id, name, external, modified }`; desktop ids are paths, browser ids are generated. |
| Autosave | 500 ms after the last change, and right away on tab switch, tab close, window close and `⌘S`/`Ctrl+S`. |
| File names | from the first heading, else the first non-empty line; Markdown markup removed; `/ \ : * ? " < > |` removed; trimmed; at most 60 characters; empty → `Untitled`. Unique in the folder with ` 2`, ` 3` … Renamed on autosave when the derived name changes, unless the name was set by hand or the file is from elsewhere. |
| Test hooks | `KALKUEL_DOCS_DIR` (desktop). Web e2e clears IndexedDB in `openDoc()` (`apps/web/e2e/helpers.ts`). |

## Steps

### W1 · Storage and autosave — Opus · `desktop`
- `apps/web/src/store.ts` with both implementations (see Contracts). Rust: commands for list/create/read/write/rename/trash in the documents folder, with the path check and safe writes (see Design). Remove `read_file`/`write_file`.
- Still **one document on screen** (tabs come in W2), but it lives in the store: typing autosaves it; **New (+)** creates a new document and shows it, the previous one stays in the folder; **Open…** starts in the documents folder; **Example** creates a new document with the example text. A file opened from elsewhere (launch argument, second start, "Open with", Open…) is shown and autosaved at its own place.
- File names follow the heading (see Contracts).
- **Remove the unsaved-changes machinery from T4:** `ask_unsaved`, `unsaved.ts`, the dirty state, `kalkuel:dirty`, the `•` in the title, `apps/web/e2e/unsaved.spec.ts`. Replace its tests with autosave tests. `⌘S` saves right away; Save as… stays.
- **Migration, so nothing is lost:** on first start of the new version, if `localStorage` has a document (`kalkuel:doc`) that is not empty and not the unchanged example, it becomes a document in the store (name from its heading). Then `kalkuel:doc`/`kalkuel:name`/`kalkuel:dirty` are removed. Test it.
- Tests:
  - Rust unit tests: names (heading, first line, markup, forbidden characters, length, ` 2`), path check (outside the folder → error, opened file → ok), safe write.
  - Web e2e: text survives a reload; New keeps the old document (`list()` has both); a heading change renames; migration from `localStorage`.
  - Desktop e2e (with `KALKUEL_DOCS_DIR`): typing creates `<heading>.md` in the folder with the text; New creates a second file; a launched external file gets the edit written to its own path.
- SPEC.md: rewrite "5. Files & export" and the "Unsaved changes" part of "Desktop app". README: one short paragraph on where documents live.
- **Done when:** the tests above pass, nothing of the T4 unsaved dialog is left, and `npm run ci` is green.

### W2 · Tabs — Sonnet · `desktop`
- A tab bar directly under the toolbar, in the browser and the app. One tab per open document: its name without `.md`; files from elsewhere get a small icon and their path as tooltip. Active tab highlighted. Too many tabs → the bar scrolls horizontally and keeps the active tab visible.
- **+** (and `⌘T`/`Ctrl+T`) opens a new document in a new tab. Close with the tab's `×`, middle click, `⌘W`/`Ctrl+W`. Closing the last tab opens a new empty one (the window stays). A document that was never written to (empty) is deleted when its tab closes.
- Switch with a click, `⌃Tab`/`⌃⇧Tab`, `⌘1`…`⌘9`. `⌘⇧T` reopens the last closed tab.
- Open… and Example open a new tab (or switch to the tab if that file is already open).
- Each tab keeps its own editor state (undo, cursor, scroll; see Design).
- **Tabs come back after a restart:** open tabs and the active tab are saved in the workspace state.
- Window title: `<active name> – Kalkül`. Desktop menu File: New Tab, Close Tab, Reopen Closed Tab (same functions as the shortcuts).
- macOS: the traffic lights stay in the toolbar row; the tab bar is below it. Check that `.desktop-mac` still looks right.
- Tests: web e2e for each action above (incl. restart = reload), desktop e2e: two tabs, switch, restart → both back. Visual views in `visual.spec.ts`: `tabs-light`, `tabs-dark`, `tabs-many` (overflow), `tabs-desktop-mac`; reference images via the `update-screenshots` label or on Linux. **Look at them** (AGENTS.md) and say in the PR that the macOS window still needs a look on a Mac.
- **Done when:** the tests and views above exist and pass, and `npm run ci` is green.

### W3 · Files from elsewhere, rename, trash — Sonnet · `desktop`
- Files from elsewhere (Open…, launch argument, second start, "Open with", `kalkuel open`) open as a tab, or switch to it if it is already open. They are autosaved in place and never renamed automatically. Closing the tab only removes it from the tab bar.
- **Open Recent** (File menu and a toolbar dropdown next to Open): the last 10 documents, from the folder and from elsewhere. Missing files are skipped.
- **Rename:** double-click a tab name → edit in place; Enter renames the file (Escape cancels). A name set by hand stops automatic renaming for that document. Also in the tab's context menu.
- **Move to Trash** (tab context menu): desktop moves the file to the system trash (the `trash` crate) and closes the tab; browser asks with `confirm()` and deletes the document.
- **Changed on disk:** before writing, compare the file's modification time with the one Kalkül read. If someone else changed it and the tab has no pending edits, reload it. If both changed, keep both: write Kalkül's text as `<name> (Kalkül).md` next to it, open that in a tab, and show a short notice.
- Desktop File menu: **Choose Documents Folder…** (native folder dialog; stored in the workspace state; open tabs from the old folder stay open).
- Browser: Chrome/Edge keep the file handle (in IndexedDB) and save in place; other browsers import the file as a new document in the store and say so in a short notice.
- Tests: web e2e (rename, trash, Open Recent, import in a browser without file handles), desktop e2e (external file autosaved and not renamed, rename on disk, changed-on-disk reload), Rust unit tests (trash path check, conflict name).
- SPEC.md and README updated.
- **Done when:** the tests above pass and `npm run ci` is green.

## Tests

| Level | Where | What | Runs |
|---|---|---|---|
| Engine | `packages/engine/test/*.test.ts` | document in → displayed text out | `npm test` |
| CLI | `apps/cli/test/cli.test.ts` | the built `kalkuel` as a real process | `npm test` |
| Rust | `apps/desktop/src-tauri` (`cargo test`) | names, path check, safe write, trash, conflicts | `npm run desktop:check` |
| Web e2e (Playwright) | `apps/web/e2e/*.spec.ts` | the editor in Chromium, store in IndexedDB; visual views in `visual.spec.ts` | `npm run test:e2e` |
| Desktop e2e | `apps/desktop/e2e/run.mjs` | the real app via `tauri-driver` on Linux, documents folder via `KALKUEL_DOCS_DIR` | `npm run test:desktop` |
| Everything | `.github/workflows/ci.yml`, pipeline gate | all of the above | `npm run ci` |

Each step writes its own tests. The desktop e2e runner starts every test with a clean data directory; give every test its own `KALKUEL_DOCS_DIR` too, and end every app process a test started (AGENTS.md, #47).

## Not part of this roadmap

Folders inside the documents folder, full-text search, sync between devices (beyond what iCloud/Dropbox do with the folder), merging conflicting edits, export to HTML/PDF, a sidebar.
