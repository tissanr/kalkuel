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
- Light, dark or automatic theme (follows the system).

---

## 5. Files & export

- Storage format: plain `.md`, no results in the file (deterministic, Git-friendly).
- One document at a time. New, Open…, Save (⌘S/Ctrl+S, back to the same file), Save as… (⌘⇧S). The current text is also kept in the browser's / app's local storage, so it survives a restart. Browser: Chrome/Edge open and save real files; other browsers open via a file picker and save as a download. Desktop app: see "Desktop app".
- **Planned, not built yet:** several documents with a document list (issue #48); folder as library (sidebar with file tree), full-text search; export to **HTML / PDF** with results filled in, **"baked" Markdown** (results appended as text: `rent + utilities = 1.530,00 €`).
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
- One window: starting the app again with a file (`kalkuel-desktop file.md`, `kalkuel open file.md`) or "Open with" / double-click on a `.md` file (file association; macOS `RunEvent::Opened`) shows that file in the running window.
- **Unsaved changes:** before New (+), Open… / Ctrl+O, Example, a file arriving from a second start or "Open with", and closing the window, the app asks if there are unsaved changes. Desktop: a native dialog with Save, Don't Save, Cancel (Save writes the file, or asks for a name if there is none, and continues only if that worked; Cancel changes nothing). Browser: `confirm()` (OK discards). The unsaved state is kept in `localStorage`, so text that was never saved to a file is still "unsaved" after a restart. An empty document and the unchanged example are not unsaved.
- Native menu: File (New, Open…, Save, Save as…, Quit), Edit (standard), View (Preview, Results, Theme). The items do the same as the toolbar.
- Window title `name.md – Kalkül`, with `•` while there are unsaved changes.
- macOS: no separate title bar; the traffic lights sit inside the toolbar, vertically centred, left of the logo. The empty parts of the toolbar move the window. The browser version is unchanged.
- The app starts at the top of the document, with the same fonts as the web version (JetBrains Mono for code).
- Content Security Policy: only the app's own resources, plus `https://api.frankfurter.dev` for exchange rates.
- **Distribution:** every release attaches a universal macOS `.dmg` (Apple Silicon + Intel) and the CLI (`kalkuel-<version>.tar.gz`), and updates the Homebrew tap `tissanr/tap` (repo `tissanr/homebrew-tap`, shared with other tools): `brew install --cask tissanr/tap/kalkuel` (app), `brew install tissanr/tap/kalkuel` (CLI, needs Node). App and CLI carry the release version (`v1.0.0` → `1.0.0`; date versions like `v2026.12.04` → `2026.12.4`). The app is only ad-hoc signed, not with an Apple Developer ID: macOS asks once before the first start ("Open Anyway").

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
