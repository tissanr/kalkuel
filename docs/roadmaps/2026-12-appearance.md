# Roadmap (done): Appearance – colour themes, accent, type, own themes, minimap

**Status: done** (A1–A5 merged into `dev` 2026-12-04/05, released in v2026.12.07). Followed by the Focus roadmap (`ROADMAP.md`).

Today Kalkül has one look in light and dark (and Auto, which follows the system). This roadmap makes the look adjustable and adds a minimap (decisions from 2026-12-04):

- **Colour themes:** a few built-in themes, each with a light and a dark variant. Light / Dark / Auto stays a separate choice.
- **Accent colour:** pick one for results, links and highlights.
- **Type:** editor font (sans, serif, mono), size and line spacing.
- **Own themes:** a theme is a small JSON file. On the desktop the files live in a `Themes` folder inside the documents folder; the browser imports them.
- **Minimap** at the right window edge, like VS Code: the whole document in tiny print, the visible part marked, click or drag to scroll.
- **Omarchy themes** (added 2026-12-04): all colour themes of [Omarchy](https://github.com/omacom/omarchy) (MIT) are built in, Omarchy `colors.toml` files can be imported as own themes, and on a Linux system with Omarchy Kalkül can follow the system theme. Omarchy themes are dark or light only: choosing one switches the mode to match.
- **Where:** the Theme button in the toolbar opens an *Appearance* popover; the View menu has the same items. The minimap is a toggle next to Preview and Results.

Earlier roadmaps: [exact decimal arithmetic](../../CHANGELOG.md) (D0–D6), [`kalkuel` CLI and desktop app](2026-12-app-cli.md) (C1–C3, T1–T6), [Workspace](2026-12-workspace.md) (W1–W3).

## Overview

| Step | What | Model | Tested by | Status |
|---|---|---|---|---|
| A1 | Colour themes and accent colour, Appearance popover, View menu | Sonnet | web e2e + visual views | ✅ #71 |
| A2 | Type: font, size, line spacing, zoom shortcuts | Sonnet | web e2e + visual views | ✅ #72 |
| A3 | Own themes from JSON files (desktop folder, browser import) | Sonnet | web e2e, desktop e2e, Rust unit tests | ✅ #73 |
| A4 | Minimap | Sonnet | web e2e + visual views | ✅ #76 |
| A5 | Omarchy themes: built in, `colors.toml` import, follow the system theme on Omarchy Linux | Sonnet | web e2e + visual views, desktop e2e, Rust unit tests | ✅ #79 |

**Model choice:** Sonnet for all steps. Nothing here touches the user's documents. The one risk is A3 (text from a file ends up in the page's CSS), which is covered by a strict check and tests.

Every step runs in the pipeline (label `desktop`, because each one changes the native menu). A step is done when its "done when" holds and `npm run ci` is green. Workflow files can't be changed by the pipeline.

## Design (as simple as possible)

- **Everything is CSS variables.** `style.css` already defines all colours as tokens in `:root` (`--bg`, `--text`, `--accent`, `--result`, …, each `light-dark(light, dark)`). A theme is just a set of values for those tokens. Applying a theme sets them on `document.documentElement.style`; removing it falls back to `style.css`. Nothing else in the CSS changes colour on its own: if a rule uses a fixed colour today, it moves to a token first.
- **One module** `apps/web/src/appearance.ts`: the list of themes, the current settings, `apply()` and the popover. `main.ts` only calls it. The minimap is its own module `apps/web/src/minimap.ts`.
- **Settings are page settings**, like Preview and Results today: one `localStorage` key `kalkuel:appearance` (JSON). The old `kalkuel:theme` (auto/light/dark) is read once and becomes the mode.
- **No new UI framework.** The popover is plain DOM + CSS like the toolbar, and closes with Escape or a click outside.
- **Results stay readable:** every theme has to keep the result column clearly separate from the text (contrast checked in a test, see A1).

## Contracts

| | |
|---|---|
| Settings | `localStorage` `kalkuel:appearance` = `{ mode: 'auto'\|'light'\|'dark', theme: string, accent: string\|null, font: 'sans'\|'serif'\|'mono', size: number, spacing: 'compact'\|'normal'\|'relaxed', minimap: boolean }`. Missing or broken → defaults (`auto`, `kalkuel`, `null`, `sans`, `16`, `normal`, `true`). `kalkuel:theme` is migrated into `mode` and removed. |
| Themes | id → `{ name, light: Tokens, dark: Tokens }`. `Tokens` = any of the colour tokens from `:root` in `style.css` (without `--`), e.g. `{ "bg": "#fdf6e3", "text": "#586e75" }`. Tokens a theme leaves out keep the default. Built in: `kalkuel` (today's look), `sepia`, `nord`, `solarized`, `contrast` (high contrast). |
| Accent | `null` = the theme's own. Otherwise a CSS colour; `--accent`, `--accent-soft`, `--result`, `--result-bg` are derived from it with `color-mix()` (soft and bg mixed with `--bg`). Presets: green (default), blue, purple, red, orange, graphite; plus a colour picker. |
| Type | `--editor-font` (sans = Inter, serif = `ui-serif, Georgia, serif`, mono = JetBrains Mono), `--editor-size` (12–24 px, step 1), `--editor-line` (compact 1.45, normal 1.7, relaxed 1.95). Only the editor changes; toolbar, tab bar and status bar keep their size. No new web fonts. |
| Own theme file | JSON, at most 64 KB: `{ "name": "…", "light": { tokens }, "dark": { tokens } }` (one of `light`/`dark` may be missing → that mode uses the default). Only known token names; every value must pass `CSS.supports('color', value)` and must not contain `;`, `{`, `}`, `url(` or `var(`. Anything else → the file is skipped with a notice that names the file and the problem. id = file name without `.json`. |
| Themes folder | desktop: `<documents folder>/Themes/` (created when first needed). Rust lists and reads only `*.json` directly in that folder (same path check as for documents). Browser: imported themes in IndexedDB `kalkuel`, store `themes`. |
| Minimap | right edge of the editor area, right of the result column, about 90 px wide (hidden below 760 px window width). Shows every line in tiny print; headings bolder, results in the result colour. The visible part is a shaded box. Click → jump there, drag → scroll. Follows the theme and the active tab. |
| Test hooks | `KALKUEL_DOCS_DIR` (desktop, as before). Web e2e clears `localStorage` and IndexedDB in `openDoc()` (`apps/web/e2e/helpers.ts`). |

## Steps

### A1 · Colour themes and accent — Sonnet · `desktop`
- `appearance.ts` with the settings and the five built-in themes (see Contracts). Today's look is `kalkuel` and must not change (the existing reference screenshots stay as they are).
- Check `style.css` for colours that are not tokens and move them to tokens, so a theme really changes everything (editor, toolbar, tab bar, status bar, popovers, the `desktop-mac` bar).
- The Theme button opens the **Appearance** popover: Mode (Auto / Light / Dark), Theme (list with a small colour preview per theme), Accent (swatches + colour picker + "Theme default"). Changes apply right away and are kept after a reload.
- View menu (desktop): **Appearance…** (opens the popover), **Mode** (Auto / Light / Dark), **Next Theme**. Remove the old "Theme" item.
- Tests: web e2e — choosing a theme changes `--bg`/`--text` (computed style); mode and theme survive a reload; `kalkuel:theme` = `dark` becomes mode dark; accent changes the result colour; "Theme default" undoes it. A contrast test: for every built-in theme, light and dark, text on background and result on result background are at least 4.5 : 1.
- Visual views: `appearance-popover`, `theme-<id>-light` and `theme-<id>-dark` for every built-in theme, `accent-blue`. **Look at them** (AGENTS.md); say in the PR which you looked at.
- SPEC.md (theme part of the editor section, the desktop menu) and README (one line).
- **Done when:** the tests and views above exist and pass, today's screenshots are unchanged, and `npm run ci` is green.

### A2 · Type — Sonnet · `desktop`
- In the Appearance popover: **Font** (Sans / Serif / Mono, each label shown in its own font), **Size** (− 16 px +), **Line spacing** (Compact / Normal / Relaxed). Only the editor changes (see Contracts); the result column stays aligned with its line.
- Shortcuts `⌘+`/`Ctrl++` bigger, `⌘−`/`Ctrl+−` smaller, `⌘0`/`Ctrl+0` back to 16 px. In the View menu as Bigger / Smaller / Actual Size. On the desktop the webview's own zoom must not react to these keys any more.
- Tests: web e2e — font, size and spacing change the computed style of `.cm-scroller` and survive a reload; the shortcuts change the size and stop at 12 and 24; results stay on their line at 24 px and in mono.
- Visual views: `type-serif`, `type-mono`, `type-24-relaxed`, `type-12-compact`. Look at them.
- SPEC.md, README if needed.
- **Done when:** the tests and views above exist and pass and `npm run ci` is green.

### A3 · Own themes — Sonnet · `desktop`
- The theme check from the Contracts in `appearance.ts` (one function, used by desktop and browser).
- Desktop: Rust commands `themes_list` (file names + content of `*.json` in `<documents folder>/Themes/`) and `themes_reveal` (opens the folder in Finder / the file manager, creating it if needed). The list is read on start and again when the window gets focus, so a theme edited in another app shows up without restart. If the active own theme disappears, the default theme is used.
- The Appearance popover lists own themes below the built-in ones. Below the list: desktop **Show Themes Folder** and **Save Current as Theme…** (writes the current colours, including a chosen accent, as `<name>.json` into the folder, so users have a file to start from). Browser: **Import Theme…** (file picker, stored in IndexedDB) and remove (×) per imported theme.
- An invalid file never breaks the page: it is skipped, and the popover shows which file and why.
- Tests:
  - Rust unit tests: only `*.json` directly in `Themes/` are listed; paths outside → error; files over 64 KB skipped.
  - Web e2e: import a valid theme → it is listed and applies; invalid files (unknown token, `url(…)`, `red; }`, broken JSON) are rejected with the notice and change nothing; a removed active theme falls back to the default.
  - Desktop e2e (with `KALKUEL_DOCS_DIR`): a JSON file in `Themes/` appears in the popover and applies; Save Current as Theme writes a file that the check accepts.
- Visual view: `theme-custom` (an imported theme) and `appearance-popover-custom` (list with own themes and a rejected file). Look at them.
- SPEC.md (theme file format, with an example) and README (a short "Own themes" paragraph with the example file).
- **Done when:** the tests and views above exist and pass and `npm run ci` is green.

### A4 · Minimap — Sonnet · `desktop`
- `minimap.ts`: a CodeMirror extension that draws the whole document into a `<canvas>` at the right edge (see Contracts). Either use a maintained package that fits (e.g. `@replit/codemirror-minimap`, if it supports the custom look below and is MIT-licensed) or write it; say in the PR which and why.
- Look: each line as thin blocks in the text colour, headings bolder, lines with a result get a small mark in the result colour on the right. The visible part is a box in `--accent-soft`. Colours come from the CSS tokens, so the minimap follows theme and mode.
- Click → that part of the document is shown; drag the box → scroll. It redraws when the document, the theme or the active tab changes, and stays fast with 5,000 lines (draw only when something changed, at most once per frame).
- Toggle **Minimap** next to Preview and Results in the toolbar, and in the View menu. On by default; the setting is kept (`minimap` in `kalkuel:appearance`). Hidden below 760 px window width.
- Tests: web e2e — the minimap is visible by default and hides with the toggle (kept after reload); a click in the lower half of the minimap scrolls the editor down; the visible box moves when the editor scrolls; hidden at 700 px width; a 5,000-line document scrolls without long tasks (> 200 ms).
- Visual views: `minimap-light`, `minimap-dark`, `minimap-desktop-mac`. Look at them, and say in the PR that the macOS window still needs a look on a Mac.
- SPEC.md and README.
- **Done when:** the tests and views above exist and pass and `npm run ci` is green.

### A5 · Omarchy themes — Sonnet · `desktop`
Omarchy (https://github.com/omacom/omarchy, MIT, default branch `quattro`) has 24 themes in `themes/<id>/`. Each has a `colors.toml` with `mode = "dark"|"light"` and colours as `"#rrggbb"`: `accent`, `selection`, `muted`, `background`, `dark_background`, `darker_background`, `lighter_background`, `foreground`, `dark_foreground`, `light_foreground`, `bright_foreground`, `red`, `yellow`, `orange`, `green`, `cyan`, `blue`, `magenta`, `brown` and `bright_*` variants (`orange`/`brown` missing in a few). Older Omarchy versions and community themes use another set: `accent`, `cursor`, `foreground`, `background`, `selection_foreground`, `selection_background`, `color0` … `color15` (terminal colours), and mark light themes with an empty file `light.mode`.

- **The data is already in the repo** (added by hand, because the pipeline has no network): `apps/web/src/themes/omarchy.json` = `{ source, commit, themes: [{ id, name, mode, colors }] }` with all 24 themes, generated by `apps/web/scripts/omarchy-themes.mjs` from a pinned commit, and `apps/web/src/themes/OMARCHY-LICENSE` (MIT notice). Use them as they are; don't download anything. README credits Omarchy.
- **One mapping** `fromOmarchy(colors, mode) → Tokens` in `appearance.ts`, used by all three parts below:
  - New key set: `bg` = background, `panel` = lighter_background, `ledger` = dark_background, `text` = foreground, `heading` = bright_foreground, `muted` = dark_foreground, `faint`/`border` from `muted`, `accent` = accent, `selection` = selection, `result` = green, `error` = red, `number` = yellow, `unit` = blue, `variable` = magenta, `keyword` = cyan.
  - Old key set (import only): first turned into the new one: color1 → red, color2 → green, color3 → yellow, color4 → blue, color5 → magenta, color6 → cyan, color8 → muted, selection_background → selection; the background shades are mixed from background and foreground.
  - Tokens without a source (`bar`, `ledger-rule`, `border-strong`, `hover`, `accent-soft`, `result-bg`, `error-bg`, `code-bg`, `active-line`, and any missing key) are mixed from background, foreground and the colour they belong to with fixed `color-mix()` shares, the same for every theme.
  - If text on background or result on result background is below 4.5 : 1, the mapping moves that colour towards the foreground (or away from the background) in small steps until it reaches 4.5 : 1. So every Omarchy theme passes the contrast test from A1 without hand-tuning.
- **Popover:** themes in groups *Kalkül*, *Omarchy*, *Own*. The list scrolls and keeps the selected theme in view. Each Omarchy entry shows a small "dark"/"light" tag.
- **Mode follows the theme:** choosing a dark-only theme sets mode Dark, a light-only one sets Light. While such a theme is active, the mode control shows the fixed mode with a short hint; choosing another mode switches back to the default theme `kalkuel`. Pairs become one theme with both variants (so Auto works): a light theme `<x>-latte` or `<x>-light` joins `<x>` if that exists (today: `catppuccin` + `catppuccin-latte` → "Catppuccin").
- **Import:** own themes (A3) also accept an Omarchy `colors.toml`, in either key set: browser Import Theme… takes `.toml`; desktop reads `Themes/<name>.toml` and `Themes/<name>/colors.toml` (with `light.mode`). A small parser for `key = "value"` lines (comments and blank lines allowed, nothing else); colour values must be `#rrggbb`; unknown keys are ignored; missing `background`/`foreground` → rejected with the notice from A3. Without `mode` and `light.mode` the mode comes from the background's lightness.
- **Follow the system on Omarchy Linux** (desktop, Linux only; nothing changes on macOS/Windows or without Omarchy):
  - Omarchy is present if `~/.config/omarchy` exists (`KALKUEL_OMARCHY_DIR` overrides `~/.config/omarchy`, and `KALKUEL_OMARCHY_SHARE` overrides `/usr/share/omarchy`, for tests).
  - Find out from Omarchy's own scripts in the repo (e.g. `bin/omarchy-theme-set`) how the active theme is stored (probably `~/.config/omarchy/current/theme`, a link to the theme folder) and say in the PR what you found.
  - Rust command `omarchy_themes`: the themes in `<share>/themes/*/` and `<config>/themes/*/` (user wins on the same id) and the active theme's id and colours. It reads only `colors.toml` and `light.mode` there.
  - The popover offers **Omarchy (system)** at the top of the Omarchy group. With it, Kalkül uses the active Omarchy theme and its mode, and checks again when the window gets focus and every 10 s while it is visible.
- Tests:
  - Web e2e: every built-in Omarchy theme applies and passes the contrast test (the A1 test covers all built-in themes); choosing a dark-only theme sets mode Dark and the light one Light; Auto with Catppuccin follows the system scheme (`page.emulateMedia`); importing a valid `colors.toml` works; invalid ones (`#zzz`, `url(…)`, no background, broken lines) are rejected and change nothing.
  - Rust unit tests: `omarchy_themes` with a fake tree (user theme wins, `light.mode` and `mode = "light"` detected, files other than `colors.toml`/`light.mode` never read, missing folders → empty list).
  - Desktop e2e (Linux, fake tree via `KALKUEL_OMARCHY_DIR`/`KALKUEL_OMARCHY_SHARE`): the themes appear; with Omarchy (system) chosen, switching the active theme in the fake tree changes Kalkül's colours after a focus or within 10 s.
- Visual views: `theme-tokyo-night`, `theme-gruvbox`, `theme-catppuccin-light`, `theme-catppuccin-dark`, `theme-white`, `appearance-popover-omarchy`. Look at them.
- SPEC.md (themes list, mode rule, `colors.toml` import, Omarchy system theme) and README.
- **Done when:** the tests and views above exist and pass and `npm run ci` is green.

## Tests

| Level | Where | What | Runs |
|---|---|---|---|
| Engine | `packages/engine/test/*.test.ts` | unchanged | `npm test` |
| Rust | `apps/desktop/src-tauri` (`cargo test`) | themes folder listing and path check, Omarchy theme listing | `npm run desktop:check` |
| Web e2e (Playwright) | `apps/web/e2e/*.spec.ts` | settings, themes, contrast, type, theme files, minimap; visual views in `visual.spec.ts` | `npm run test:e2e` |
| Desktop e2e | `apps/desktop/e2e/run.mjs` | own themes from the `Themes` folder | `npm run test:desktop` |
| Everything | `.github/workflows/ci.yml`, pipeline gate | all of the above | `npm run ci` |

New visual views need reference images: on Linux (the pipeline) with `--update-snapshots=all`, elsewhere with the `update-screenshots` label (AGENTS.md).

## Not part of this roadmap

Themes per document, a theme editor with colour pickers for every token, sharing or downloading themes from the web, changing the toolbar's font or size, syntax colours per Markdown element beyond the existing tokens, a minimap in the CLI.
