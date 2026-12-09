# Kalkül – Specification (draft v0.1)

> A Markdown editor that calculates. Notes, headings, lists and tables like in Obsidian/Typora –
> and every calculation line is evaluated live like in Numi.

---

## 1. Goal & scope

**Goal:** A document is plain Markdown (`.md`) and stays readable in any other editor,
but in Kalkül results appear next to calculation lines – live, with units, currencies,
percentages, variables and dates.

**Typical use cases**
- Budget/cost planning with prose around it
- Quotes and project costing (hours × rate, discounts, VAT)
- Travel/moving planning (currencies, distances, time zones)
- Technical notes with unit calculations

**Out of scope (v1):** real-time collaboration, cloud sync, third-party plugins,
symbolic math (CAS), charts.

---

## 2. Core principle: what gets calculated?

This is the central design decision. Proposal: **a hybrid of three mechanisms.**

### 2.1 Auto-detection (default)
Every line outside code blocks that parses **entirely** as an expression is calculated.
Prose is ignored because it doesn't parse.

```markdown
## Rent & utilities

The base rent goes up in January.

rent = 1.250 €                      → 1.250,00 €
utilities = 280 €                   → 280,00 €
rent + utilities                    → 1.530,00 €
prev * 12                           → 18.360,00 €
```

- The result appears **right-aligned** in a result column (like Numi) and is **not** written to the file.
- List items are detected too: `- Hotel: 3 * 89 €` → the label before `:` is ignored (Numi behaviour).

### 2.2 Explicit calculation blocks
```` ```calc ```` blocks force calculation mode for every line (even where detection would be unsure).
In other editors they show up as a normal code block – the file stays clean.

### 2.3 Inline expressions in prose
Syntax: `` `= expression` `` (inline code starting with `=`).

```markdown
The project costs `= hours * rate` in total, which is
`= (hours * rate) / budget as %` of the budget.
```
In the editor the result is shown as a badge right after the expression; in preview/export it replaces it.

### 2.4 Excluded
- Contents of normal code blocks (```` ```js ```` etc.), frontmatter, HTML, links/URLs.
- Lines starting with `//` or `#` (without a space → comment) – optional, see open questions.

---

## 3. Calculation engine (features)

| Area | Examples | Priority |
|---|---|---|
| Basic arithmetic, brackets, powers | `(3 + 4) * 2^3`, `17 mod 5` | MVP |
| Variables | `rate = 95 €/h`, `rate * 40 h` | MVP |
| References | `prev`, `sum`, `total`, `avg` (up to the last blank line / heading) | MVP |
| Percentages | `20 % of 150`, `150 + 19 %`, `50 as % of 200`, `5 % off 80 €` | MVP |
| Units | length, mass, volume, area, time, temperature, data (GB/MB), speed | MVP |
| Conversion | `5 km in miles`, `3 h 20 min in min`, `to`, `as`, `in` | MVP |
| Currencies | `100 USD in EUR`, `€`, `$`, ISO codes; rates from an API, cached offline | MVP |
| Number formats | `in hex`, `in bin`, `in sci`, German notation `1.234,56` switchable | v1 |
| Date & time | `today + 3 weeks`, `days until 24.12.`, `time in Tokyo` | v1 |
| Functions | `round`, `sqrt`, `min/max`, `abs`, `log`, trigonometry | v1 |
| Section scope | `sum` only covers the current heading | v1 |
| Tables | column/row sums in Markdown tables (`=sum(col)` in a cell) | v2 |
| Custom functions/units (JS) | like Numi extensions | v2 |
| Crypto | `0,1 BTC in EUR` | v2 |

**Language:** keywords in English (`in`, `of`, `as`) **and** German (`von`, `in`, `als`, `heute`).

**Error behaviour:** lines that don't parse → no result, no error (prose).
In `calc` blocks → a subtle error icon with a tooltip.

**Dependencies:** when `rent` changes, all dependent lines are recalculated
(the document is evaluated top-down; target < 5 ms for 1,000 lines).

---

## 4. Editor (Markdown)

- **Live preview mode** (like Obsidian): Markdown syntax is visible around the cursor and rendered elsewhere.
  Code fences (```` ```calc ````/```` ``` ````) are hidden unless the cursor is inside the block; the info string (`calc`) shows as a small label at the top of the block.
- Switchable: *Live preview* on/off (off = source). *Preview only* is not built yet.
- CommonMark + GFM: headings, lists, checkboxes, tables, code, quotes, links, images.
- Result column on the right, can be hidden; click a result = copy to clipboard.
- Syntax highlighting for calculation lines (numbers, units, variables, operators in colour).
- Autocompletion for variables, units and currencies.
- Hover over a variable → shows its current value and defining line.
- Keyboard: `Cmd+Shift+C` copies the line's result. (`Cmd+Enter` to insert it is not built yet.)
- Light, dark or automatic mode (follows the system), separate from the colour theme. Five built-in colour themes (Kalkül, Sepia, Nord, Solarized, High contrast), each with a light and a dark variant, and an accent colour (presets or a picker; "Theme default" resets). The Theme button opens an Appearance popover. Settings are kept in `kalkuel:appearance` (the old `kalkuel:theme` is migrated). The same popover sets the editor font (Sans, Serif, Mono), size (12–24 px, default 16) and line spacing (Compact, Normal, Relaxed); only the editor changes and results stay on their line. ⌘/Ctrl +, − and 0 change the size or reset it to 16 px (on the desktop the webview zoom is off).
- Minimap: about 90 px wide at the right edge of the editor, every line in tiny print (headings bolder, a mark in the result colour for lines with a result), the visible part as a shaded box (`--accent-soft`). A click shows that part of the document, dragging scrolls. Colours come from the theme tokens. On by default; toggle "Minimap" in the toolbar and View menu, kept as `minimap` in `kalkuel:appearance`. Hidden below 760 px window width. It is drawn at most once per frame.
- Own themes are JSON files, at most 64 KB: `{ "name": "Ocean", "light": { "bg": "#eef6fb", "text": "#17324a" }, "dark": { "bg": "#0d1b28" } }`. `light` and/or `dark` hold colour tokens (`bg`, `bar`, `panel`, `ledger`, `ledger-rule`, `text`, `heading`, `muted`, `faint`, `border`, `border-strong`, `hover`, `accent`, `accent-soft`, `result`, `result-bg`, `error`, `error-bg`, `number`, `unit`, `variable`, `keyword`, `code-bg`, `active-line`, `selection`, `on-accent`); tokens left out keep the default. Every value must be a valid CSS colour without `;`, `{`, `}`, `\`, `url(` or `var(`; unknown tokens or keys are refused. A file that fails the check is skipped and the Appearance popover names the file and the problem. The id is the file name without `.json`. Desktop: files directly in `<documents folder>/Themes/` (read at start and when the window gets focus; popover: Show Themes Folder, Save Current as Theme… writes the current colours, accent included). Browser: Import Theme… keeps the file in IndexedDB (`themes`), × removes it. If the active own theme disappears, the default theme is used.
- Omarchy themes: all 24 themes of Omarchy (MIT; data in `apps/web/src/themes/omarchy.json`, notice in `OMARCHY-LICENSE`) are built in, ids `omarchy-<id>`. The popover groups themes as *Kalkül*, *Omarchy*, *Own*; Omarchy entries carry a "dark"/"light" tag; the list scrolls and keeps the selected theme in view. One mapping `fromOmarchy` turns Omarchy colours into tokens (`bg` = background, `panel` = lighter_background, `ledger` = dark_background, `text` = foreground, `heading` = bright_foreground, `muted` = dark_foreground, `accent`, `selection`, `result` = green, `error` = red, `number` = yellow, `unit` = blue, `variable` = magenta, `keyword` = cyan; the other tokens are mixed from background, foreground and their colour with fixed shares; `code-bg` and `active-line` are the foreground at low opacity, so the selection, drawn behind the lines, stays visible). Text on background and result on result background always reach 4.5 : 1 (the colour is moved towards black or white until they do); muted text reaches 3 : 1.
- Mode follows the theme: a dark-only theme sets mode Dark, a light-only one Light. While one is active the mode control shows the fixed mode with a hint; choosing another mode goes back to the default theme `kalkuel`. A light theme `<x>-latte` or `<x>-light` joins `<x>` as one theme with both variants (Catppuccin), so Auto works.
- `colors.toml` import: own themes also accept an Omarchy `colors.toml` (browser: Import Theme… takes `.toml`; desktop: `Themes/<name>.toml` and `Themes/<name>/colors.toml`, where a `light.mode` file means light). Only `key = "value"` lines, `#` comments and blank lines; known colour values must be `#rrggbb`; unknown keys are ignored; `background` and `foreground` are required. Both key sets work: the new one (`background`, `foreground`, `accent`, `green` …) and the old one (`color0`–`color15`, `selection_background` …). Without `mode = "…"` the mode comes from the background's lightness. A bad file is skipped with the notice.
- Omarchy (system), desktop on Linux only: present if `~/.config/omarchy` exists (`KALKUEL_OMARCHY_DIR` replaces it, `KALKUEL_OMARCHY_SHARE` replaces `/usr/share/omarchy`, `KALKUEL_OMARCHY_STATE` replaces `~/.local/state/omarchy`, else `$XDG_STATE_HOME/omarchy`). The Rust command `omarchy_themes` lists the themes in `<share>/themes/*/` and `<config>/themes/*/` (user wins) and the active one: named in `<current>/theme.name`, colours from the applied copy `<current>/theme/` (else the theme of that name), where `<current>` is `<state>/current` (Omarchy now) or `<config>/current` (older Omarchy). It reads only `colors.toml` and `light.mode`. The popover offers *Omarchy (system)* at the top of the Omarchy group; it follows the active theme and its mode. **Default on Omarchy:** when the stored settings name no theme, *Omarchy (system)* is used (and stored with the next change); a theme chosen by hand stays. **Instant:** Rust watches `<current>` (inotify, `theme.name`/`theme`, 150 ms debounce) and the page reads the theme again right after a switch; it is also checked on window focus and every 10 s while the window is visible.

---

### 4.w Toolbar modes

`toolbar` in `kalkuel:appearance` (`always`, `reveal`, `off`; default `reveal` in the desktop app, `always` in the browser; set on the settings page or in View → Toolbar). Only the toolbar is affected; tabs, status bar and minimap keep their own settings. **Reveal:** while you write the toolbar slides up out of the window (180 ms, its own height; none with reduced motion) and the tab bar and editor move up into its place; its contents are hidden (opacity 0, not focusable). When it is shown again it slides back down and pushes them down; a mouse move fades them in (150 ms; only a real change of the pointer position counts: WebKit sends `mousemove` when the page scrolls or changes under a still pointer, Hyprland when it hides the cursor on a key press), they fade out 1.5 s after the last move or on typing, unless the pointer is over the toolbar, a control in it has focus, or a popover/menu is open. **Off:** no toolbar row. ⌘⇧B / Ctrl+⇧B (View → Show Toolbar) shows it until the next ⌘⇧B or 1.5 s after the pointer leaves it; in `always` it only says "Toolbar is always shown" in the status bar for 2 s. macOS app: the traffic lights follow the toolbar contents (`set_traffic_lights`); in `off` the tab bar moves the window and the lights show while the pointer is in the top 40 px.

### 4.x Command palette

⌘K/Ctrl+K (also View → Command Palette…, works with the toolbar off) opens a centred box with a search field. It lists every command from `commands.ts` (title and shortcut; switches show ✓ when on), the themes as "Theme: <name>" and the open tabs as "Go to: <name>". Fuzzy match on the title; ↑/↓ select, Enter runs and closes, Escape closes and returns focus to the editor. Recently used commands come first (kept in `kalkuel:recent-commands`).

### 4.x Settings page

⌘,/Ctrl+, (and Settings… in the native menu or the ☰ menu) opens a panel over the whole window (browser and app); Escape, ⌘,/Ctrl+, again or × closes it. Sections: **Appearance** (the Appearance popover's controls, drawn by the same function), **View** (Toolbar mode, Live Preview, Results, Minimap), **Documents** (desktop: the documents folder and Change…; browser: a line saying documents are stored in this browser, see "5. Files & export"), **Keyboard** (read-only list of all shortcuts). Changes apply right away and are stored like those from the toolbar. All toolbar buttons, menu items and shortcuts run the one command list in `apps/web/src/commands.ts`.

## 5. Files & export

- Storage format: plain `.md`, no results in the file (deterministic, Git-friendly).
- **Documents live in a store.** Desktop: one `.md` file per document in the documents folder, by default `~/Documents/Kalkül` (Linux: `$XDG_DOCUMENTS_DIR/Kalkül`, else `~/Documents/Kalkül`), created on first start; `KALKUEL_DOCS_DIR` overrides it. Browser: IndexedDB database `kalkuel` (store `docs`: `id`, `name`, `text`, `modified`, `pinned`; store `state`).
- **Everything saves itself:** 500 ms after the last change, and right away before another document is shown, when the window closes or the page is left, and on ⌘S/Ctrl+S (Save). There is no "unsaved changes" dialog: nothing can be lost.
- **File names follow the first heading** (else the first non-empty line, frontmatter and code-block fences skipped): Markdown markup and `/ \ : * ? " < > |` removed, trimmed, at most 60 characters, empty → `Untitled`; ` 2`, ` 3` … if the name is taken. The file is renamed on autosave when the name changes, unless the name was set by hand or the file is from elsewhere.
- **Tabs.** A tab bar sits directly under the toolbar (browser and app), one tab per open document, labelled with its name without `.md`; the active tab is highlighted; files from elsewhere show a small link icon and their path as tooltip. Too many tabs: the bar scrolls horizontally and keeps the active tab visible. **+** and ⌘T/Ctrl+T open a new empty document in a new tab. Close: the tab's `×`, middle click, ⌘W/Ctrl+W; closing only closes, the document stays in the store, except an empty document, which is deleted. Closing the last tab opens a new empty one. Switch: click, Ctrl+Tab / Ctrl+⇧Tab, ⌘1…⌘9 (nth tab). ⌘⇧T reopens the last closed tab (as long as its document still exists). Each tab keeps its own editor state (undo history, cursor, scroll). Open tabs, the active tab and recently closed tabs are saved in the workspace state (desktop `workspace.json`, browser IndexedDB `state`) and come back after a restart; tabs of files from elsewhere come back too (if the file still exists).
- **New** (+) creates an empty document in the store and shows it in a new tab; the previous one stays. **Example** creates a new document with the example text in a new tab. **Open…** (⌘O): desktop: native dialog starting in the documents folder; the file is shown and saved at its own place, never renamed. Browser: the file's text becomes a new document in the store. **Save as…** (⌘⇧S) writes a copy where the user chooses (browser: Chrome/Edge save dialog, others a download); the document on screen stays where it is.
- At start the app shows the tabs of last time with the one shown last active, plus the file it was started with (desktop) or a migrated document (below), which become the active tab; with no tabs and no documents, a new document with the example text. Opening a file that is already open switches to its tab.
- **Migration:** a document from before the store (`localStorage` `kalkuel:doc`) that is not empty and not the unchanged example becomes a document in the store (named from its heading) and is shown. Then `kalkuel:doc`, `kalkuel:name` and `kalkuel:dirty` are removed.
- **Files from elsewhere** (Open…, launch argument, second start, "Open with", `kalkuel open`) open as a tab, or switch to the tab if the file is already open. They are saved in place and never renamed automatically; closing the tab only removes it from the tab bar (an empty one is never deleted). Browser: Chrome/Edge keep the file handle (in IndexedDB) and save in place; other browsers import the file as a new document in the store and say so in a notice under the tab bar.
- **Open Recent** (File menu on macOS, ☰ menu on Linux, and the ▾ button next to Open): the last 10 documents shown, from the folder and from elsewhere, most recent first; files that no longer exist are skipped.
- **Rename:** double-click a tab name (or tab context menu → Rename) to edit it in place; Enter renames the file (on the desktop on disk, next to the old one), Escape cancels. A name set by hand stops automatic renaming for that document.
- **Move to Trash** (tab context menu): desktop moves the file (also one from elsewhere) to the system trash and closes the tab; browser asks with `confirm()` and deletes the document. A trashed document is not reopened by ⌘⇧T.
- **Changed on disk (desktop):** before writing, the file's modification time is compared with the one Kalkül last saw. If someone else changed the file and the tab has no pending edits, the tab is reloaded when the window gets focus. If both changed, nothing is overwritten: Kalkül's text is written as `<name> (Kalkül).md` next to the file (numbered if taken), the tab shows that file, and a notice says so.
- **Changing the documents folder** (desktop: settings page → Documents → **Change…**, or File → **Choose Documents Folder…**, same flow), e.g. into Dropbox or iCloud Drive. The Documents section shows the folder's path (a long path keeps its end visible; click → Show in Finder / the file manager). After the native folder dialog, the current folder, a folder inside it or one containing it is refused with the reason (notice and settings page). Otherwise a native dialog asks: **Move N documents to "<new>"** / **Leave them where they are** / **Cancel**; it says how many `.md` files the new folder already has (fine, e.g. the same Dropbox folder on a second Mac: they show up as documents). With nothing to move it does not ask. Pending edits are saved first. The choice is kept in `workspace.json` and used after a restart. Browser: the section only says "Documents are stored in this browser."
  - **Move** (Rust `docs_move_to`): every `.md` directly in the old folder, then the `Themes` folder. Same volume → `rename`; otherwise copy to a temporary file, rename it into place, read it back and compare, only then delete the original (a crash leaves every document readable in the old or new folder, at worst twice). Nothing is overwritten: a taken name gets ` 2`, ` 3` … (themes too). The first error stops it: what was moved is used from its new place, the rest stays in the old folder and keeps working; the notice and the settings page name the files not moved and why. Open tabs, recently closed tabs, Open Recent, names set by hand and the active tab follow to the new paths (`workspace.json`).
  - **Leave:** new documents go to the new folder; the old documents stay where they are, their open tabs keep saving there (shown as files from elsewhere).
  - `KALKUEL_DOCS_DIR` sets the folder at start; a folder chosen while it was set is kept at the next start with the same `KALKUEL_DOCS_DIR`, one chosen without it is not. Tests only: `KALKUEL_PICK_FOLDER` is returned instead of opening the folder dialog, `KALKUEL_MOVE_ANSWER` = `move`/`leave`/`cancel` answers the move dialog.
- **Planned, not built yet:** folder as library (sidebar with file tree), full-text search; export to **HTML / PDF** with results filled in, **"baked" Markdown** (results appended as text: `rent + utilities = 1.530,00 €`).
- Frontmatter for document settings. Today only `locale` (`en` or `de`) is read; `currency` and `precision` are ideas.
  ```yaml
  ---
  locale: de-DE
  currency: EUR
  precision: 2
  ---
  ```

---

## Command line

`kalkuel [options] <expression…> | <file.md> | [-]`

- Options may appear anywhere: `--json`, `--locale en|de`, `--offline`, `--repl`, `--help`, `--version`.
- Exchange rates are loaded only when the input mentions a currency (a code such as `USD` or a symbol such as `€`). Order: today's cache → fetch `KALKUEL_RATES_URL` (5 s timeout; the result is cached) → an older cache → built-in approximate rates, with `Exchange rates: approximate (offline)` on stderr. `--offline` uses the cache if present and never fetches. The cache is `rates.json` in `KALKUEL_CACHE_DIR` (default `$XDG_CACHE_HOME/kalkuel` or `~/.cache/kalkuel`).
- **Interactive (REPL):** `--repl`, or no argument when stdin is a terminal. Each line is added to one document in memory and its result printed (`⚠ message` for errors, nothing for prose), so variables, `prev` and `sum` work as in the editor. `:clear` empties the document, `:quit` or Ctrl-D ends.
- No argument (stdin not a terminal) or `-`: the document is read from stdin. One argument ending in `.md`, `.markdown` or `.txt`: that file. Anything else: all arguments joined with spaces form one expression.
- Expression: the result goes to stdout (exit 0). An error or "Not a calculation" goes to stderr (exit 1).
- Document: the input is printed unchanged, with ` → result` after each calculated line (after the `` `= expr` `` span for inline expressions). Errors show as `→ ⚠ message`; they do not change the exit code. Frontmatter `locale` overrides `--locale`.
- `--json`: expression → `{"text"}` or `{"error"}`; document → `{"lines": [{"line", "text" | "error" | "inline": [{"text" | "error"}]}], "vars": {name: text}}` (1-based lines, only lines with a result).
- `kalkuel open <file>`: starts the desktop app (`KALKUEL_APP`; default `open -a Kalkül` on macOS, `kalkuel-desktop` elsewhere) detached with the file's absolute path, exit 0. A missing file is an error (exit 2).
- Exit codes: 0 ok, 1 expression error, 2 unknown option or missing file.

---

## Desktop app

- A Tauri 2 window around the web editor (`apps/web` build), no second UI. Window title "Kalkül", 1100×800. Product name `Kalkül`, bundle id `io.kalkuel.app`, binary `kalkuel-desktop`.
- Open… and Save as… use the native file dialogs.
- One window: starting the app again with a file (`kalkuel-desktop file.md`, `kalkuel open file.md`) or "Open with" / double-click on a `.md` file (file association; macOS `RunEvent::Opened`) shows that file in the running window, after the document on screen was saved.
- **Files (see "5. Files & export"):** Rust owns the file system. The page reads and writes only through store commands (`docs_list`, `docs_create`, `docs_read`, `docs_write`, `docs_rename`, `docs_trash`, `docs_discard`, `docs_stat`, `docs_reopen`, `docs_state`, `docs_save_state`), and Rust accepts a path only if it is directly inside the documents folder or was opened by the user (dialog, launch argument, second start, "Open with"). Writes go to a temporary file in the same folder, which is then renamed over the document: a failed write never leaves a half-written file. `workspace.json` in the app data dir keeps names set by hand and the page's state (the document shown last).
- Closing the window or Quit saves the document first, then the app exits. There is no "unsaved changes" dialog.
- Native menu (macOS only): Kalkül (About, Settings…, Services, Hide, Hide Others, Show All, Quit Kalkül), File (New Tab, Close Tab, Reopen Closed Tab, Open…, Open Recent, Save, Save as…, Choose Documents Folder…), Edit (standard), View (Preview, Results, Minimap, Toolbar ▸ Always/Reveal/Off, Show Toolbar, Command Palette…, Appearance…, Mode, Next Theme, Bigger, Smaller, Actual Size). The items do the same as the toolbar and the shortcuts.
- ☰ menu (Linux and Windows): no native menu bar. A ☰ button at the right end of the toolbar (after the Appearance button; not in the browser, not on macOS) opens a menu: New Tab, Open…, Open Recent… (opens the recent list), Save, Save as…, Reopen Closed Tab | Choose Documents Folder… | Command Palette…, Appearance…, Settings… | Quit, with shortcuts on the right. It stays inside the window; Escape or a click elsewhere closes it. With the toolbar **off** (and not shown by ⌘⇧B/Ctrl+⇧B), a second ☰ sits at the right end of the tab bar, so the menu stays one click away; it goes away while the toolbar, with its own ☰, is shown. In *Reveal* the toolbar ☰ fades with the other controls. Editing keys (undo, cut, copy, paste, select all) work without a menu; everything else is in the command palette, also with the toolbar off.
- Quit with `⌘Q` (macOS: in the app menu "Kalkül") or `Ctrl+Q` (Linux/Windows: handled by the page, also ☰ → Quit). Quitting saves like closing the window.
- Window title `name.md – Kalkül`.
- macOS: no separate title bar; the traffic lights sit inside the toolbar, vertically centred, left of the logo; the tab bar is a separate row below the toolbar. The empty parts of the toolbar move the window. The browser version is unchanged.
- The app starts at the top of the document, with the same fonts as the web version (JetBrains Mono for code).
- Content Security Policy: only the app's own resources, plus `https://api.frankfurter.dev` for exchange rates.
- **Distribution:** every release attaches a universal macOS `.dmg` (Apple Silicon + Intel) and the CLI (`kalkuel-<version>.tar.gz`), and updates the Homebrew tap `tissanr/tap` (repo `tissanr/homebrew-tap`, shared with other tools): `brew install --cask tissanr/tap/kalkuel` (app), `brew install tissanr/tap/kalkuel` (CLI, needs Node). App and CLI carry the release version (`v2026.12.04` → `2026.12.4`). The app is only ad-hoc signed, not with an Apple Developer ID: macOS asks once before the first start ("Open Anyway").

---

## 6. Technical architecture (proposal)

| Layer | Technology | Reason |
|---|---|---|
| App shell | **Tauri 2** (macOS; Linux builds for tests) | small, fast, native file access |
| UI | TypeScript, no UI framework (the editor is CodeMirror) | |
| Editor | **CodeMirror 6** | decorations/widgets for the result column & live preview, Markdown parser (Lezer) built in |
| Calculation engine | **own parser in TypeScript** (Pratt parser) | Numi syntax (`of`, `in`, `%`, labels) doesn't fit the mathjs grammar |
| Units / numbers | own unit system, `decimal.js` for exact decimal arithmetic (40 significant digits, round half up) | no float errors with money |
| Currencies | frankfurter.dev (ECB rates), cached daily | free, no API key |

The engine is a **standalone package** (`packages/engine`) without UI dependencies → testable,
and used by the web editor, the desktop app and the CLI.

```
kalkuel/
├─ packages/engine/   # lexer, parser, evaluator, units, currencies (+ tests)
├─ apps/web/          # editor: Vite + CodeMirror 6 (+ Playwright tests)
├─ apps/desktop/      # Tauri 2 around the apps/web build (+ desktop e2e)
├─ apps/cli/          # the `kalkuel` command
└─ SPEC.md
```

---

## 7. Effort estimate (original plan, kept for reference)

| Package | Content | Effort (1 developer) |
|---|---|---|
| M1 Engine core | lexer/parser, arithmetic, variables, `prev/sum`, percentages, tests | 1–1.5 weeks |
| M2 Units & currencies | unit system, conversion, rates API + cache | 1 week |
| M3 Editor integration | CodeMirror, line detection, result column, highlighting | 1 week |
| M4 Markdown live preview | rendering around the cursor, tables, checkboxes | 1–1.5 weeks |
| M5 Desktop app | Tauri, open/save files, sidebar, settings | 0.5–1 week |
| M6 Date/time, inline expressions, export | | 1–1.5 weeks |
| **Total v1** | | **approx. 6–8 weeks** |

**With me as implementer:** a working **prototype (M1 + M3 + basic Markdown, as a web app)**
is doable in one or a few sessions. Most of the effort lies in the details of the engine
(units, edge cases of the natural syntax) and in polishing the live preview.

**Biggest risks**
1. **Ambiguity of prose vs. calculation** – e.g. `Meeting 3 - 4 pm` would be calculated as `-1`. → heuristics + `calc` blocks as a way out.
2. **German number notation** (`1.234,56` vs. `1,234.56`) – must be unambiguous per document/locale.
3. **Live preview** is the fiddliest part of the UI.

---

## 8. Open questions

1. ~~**Platform:** desktop (Tauri, macOS) first – or rather a web app / PWA?~~ Decided: both, from one code base – the web app, the same editor as a Tauri app on macOS, and a CLI.
2. **Auto-detection on by default** – or only `calc` blocks + inline (safer, but less of a "Numi feel")?
3. ~~**Default locale** German or English?~~ Decided: English (`€1,234.56`); German via frontmatter `locale: de`.
4. Should results **optionally be written to the file** (e.g. as `<!-- = 1.530 € -->`)?
5. Comment syntax: Numi uses `#` for headings and `//` for comments – in Markdown `#` is a heading. Proposal: only `//`.

---

## 9. MVP proposal (first milestone) – done

Web app (Vite + CodeMirror 6), later packaged in Tauri:
- Markdown with highlighting + basic live preview (headings, bold/italic, lists)
- Auto-detection of calculation lines, result column on the right
- Arithmetic, variables, `prev`/`sum`, percentages, basic units, EUR/USD
- Local storage (open/save file)
