# Kalkül

A Markdown editor that calculates – notes and calculations in one document, inspired by Numi. Runs in the browser, as a macOS app and on the command line (`kalkuel`). Early version.

Behaviour: [SPEC.md](SPEC.md). What is being built now, step by step: [ROADMAP.md](ROADMAP.md) (earlier roadmaps in `docs/roadmaps/`). What was built when, and in which release: [CHANGELOG.md](CHANGELOG.md). Rules for everyone working on the code (people and agents): [AGENTS.md](AGENTS.md).

## Install (macOS, Homebrew)

```bash
brew trust --tap tissanr/tap              # once: Homebrew 7 loads third-party taps only when trusted
brew install --cask tissanr/tap/kalkuel   # the app (Kalkül.app)
brew install tissanr/tap/kalkuel          # the `kalkuel` command (needs Node, Homebrew installs it)
```

The app is not signed with an Apple Developer ID yet, so macOS refuses the first start. Allow it once in System Settings → Privacy & Security → "Open Anyway". Every release updates the formula and cask in the tap [tissanr/homebrew-tap](https://github.com/tissanr/homebrew-tap) (`brew tap tissanr/tap`); `brew upgrade` gets them.

## Install (Linux, from source)

Needs Node and npm; for the desktop app also Rust and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) (WebKitGTK 4.1).

```bash
make                    # builds the `kalkuel` command and the desktop app (kalkuel-desktop)
sudo make install       # to /usr/local: bin/kalkuel, bin/kalkuel-desktop, .desktop entry, icons
make cli && sudo make install-cli   # only the command, without Rust
make appimage           # a portable Kalkül_<version>_amd64.AppImage in apps/desktop/src-tauri/target/release/bundle/appimage
sudo make uninstall
```

`make install` does not build; it takes `PREFIX` (default `/usr/local`) and `DESTDIR` for packaging, e.g. `make DESTDIR="$pkgdir" PREFIX=/usr install`. `kalkuel open file.md` finds `kalkuel-desktop` on the `PATH`.

## Where documents live

Every document saves itself as you type, there is no Save to forget. In the app each document is a plain `.md` file in `~/Documents/Kalkül/`, named after its first heading (`Einkauf.md`), so you can use the folder with Finder, Git or iCloud; files opened from elsewhere are saved at their own place (File → Open Recent brings them back; double-click a tab to rename it, right-click for Move to Trash). In the browser the documents are kept in the browser's storage (IndexedDB). Save as… (⌘⇧S) writes a copy anywhere.

To keep them somewhere else, e.g. in Dropbox or iCloud Drive: Settings (`⌘,`) → Documents → **Change…** (or File → Choose Documents Folder…), pick the folder, then choose **Move N documents** (they and the `Themes` folder move along; nothing is overwritten, a taken name gets a number) or **Leave them where they are**.

## Development

```bash
npm install
npm run dev        # editor at http://localhost:5173
npm test           # engine tests
npm run test:e2e   # browser tests (Playwright); also writes screenshots to apps/web/shots/
npm run test:desktop  # desktop app tests (Linux with tauri-driver; skipped elsewhere)
npm run ci         # typecheck + all tests, same as GitHub CI
npm run build      # production build to apps/web/dist
```

## Structure

- `packages/engine` – calculation engine without UI (lexer, parser, units, currencies, Markdown line detection)
- `apps/web` – editor (Vite + CodeMirror 6) with live preview, result column, autocompletion, colour themes (light/dark), accent colour and a minimap
- `apps/cli` – the `kalkuel` command (see below)
- `apps/desktop` – the desktop app: Tauri 2 around the `apps/web` build (see below)

## Command palette

`⌘K` / `Ctrl+K` opens a search field for every command, every theme ("Theme: …") and every open tab ("Go to: …"). ↑/↓ and Enter pick, Escape closes; recently used commands come first.

## Settings

`⌘,` / `Ctrl+,` (or Settings… in the menu) opens a settings page over the whole window; Escape, `⌘,` again or × closes it. Appearance has the same controls as the Appearance popover, View has the Live Preview, Results and Minimap switches, Documents shows (and in the app changes) where documents live, Keyboard lists all shortcuts. Changes apply right away.

The toolbar can be *Always* shown, *Reveal*ed when the mouse moves, or *Off* (View → Toolbar or the settings page); `⌘⇧B` / `Ctrl+⇧B` shows it for a moment.

## Own themes

A theme is a small JSON file (max. 64 KB). Put it in the `Themes` folder inside the documents folder (desktop: Appearance → Show Themes Folder; *Save Current as Theme…* writes a file to start from) or import it in the browser (Appearance → Import Theme…). Colours left out keep the default; invalid files are skipped with a notice.

```json
{
  "name": "Ocean",
  "light": { "bg": "#eef6fb", "text": "#17324a", "accent": "#0b6fa4" },
  "dark": { "bg": "#0d1b28", "text": "#cfe3f3", "accent": "#5ab4e8" }
}
```

### Omarchy themes

All 24 colour themes of [Omarchy](https://github.com/omacom/omarchy) (MIT, notice in `apps/web/src/themes/OMARCHY-LICENSE`) are built in. They are dark or light only: choosing one switches the mode. An Omarchy `colors.toml` can be imported like an own theme (`Themes/<name>.toml` or `Themes/<name>/colors.toml`, or Import Theme… in the browser). On Omarchy Linux, *Omarchy (system)* is the default theme and follows the active Omarchy theme the moment it changes.

## Command line

Install with Homebrew (above), or from the repo: `npm run build -w @kalkuel/cli && npm link -w @kalkuel/cli`.

```bash
kalkuel '19.99 € * 3'              # → €59.97
kalkuel budget.md                  # prints the document with results after each line (" → ")
cat notes.md | kalkuel --json      # results as JSON
kalkuel                            # interactive: one line in, one result out (:clear, :quit)
kalkuel open budget.md             # opens the file in the desktop app
```

Options: `--json`, `--locale en|de`, `--offline` (no fetching; cached or built-in exchange rates), `--repl`, `--help`, `--version`. Exchange rates are fetched only when the input has a currency, and cached for the day. Exit codes: 0 ok, 1 calculation error (expression), 2 usage error or missing file. See SPEC.md, "Command line".

## Desktop app

The web editor in its own window (Tauri 2): native Open/Save dialogs and menu, `.md` files open with a double-click or "Open with" in the running window. On macOS the window has no separate title bar. Install it with Homebrew (above), or build it yourself.

Building needs Rust and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) (on Linux: WebKitGTK 4.1).

```bash
npm run desktop:dev                   # app window with the Vite dev server (hot reload)
npm run desktop:build                 # release bundle in apps/desktop/src-tauri/target/release/bundle
npm run desktop:build -- --no-bundle  # only the binary (kalkuel-desktop); extra arguments go to `tauri build`
npm run desktop:check                 # cargo fmt --check, clippy, cargo test (part of npm run ci)
npm run test:desktop                  # runs the real app via tauri-driver (Linux only, part of npm run ci)
```

## How work gets done

- Features come from GitHub issues labelled `roadmap`. A pipeline (`.github/workflows/roadmap.yml`, Claude Code in GitHub Actions) works through them one by one and merges into `dev` when `npm run ci` is green.
- Changes to workflows and CI are made by hand, in their own PR into `dev`.
- Releases: every Monday (or by hand) a release PR `dev` → `main` collects the changelog. Merging it creates the GitHub release `vYYYY.MM.DD` with the macOS app and the CLI attached, and updates the Homebrew tap.

## What gets calculated

- Every line that reads entirely as a calculation (prose is ignored); `Label: expression` and list items work too
- Every line in ```` ```calc ```` blocks
- Inline in text: `` `= expression` ``
- Variables (`rate = 95 €/h`), `prev`, `sum`/`total`, `avg` (up to the last blank line/heading)
- Percentages (`20 % of 150`, `+ 19 %`, `5 % off`, `50 as % of 200`), units, currencies (ECB rates), `in hex/bin`
- Keywords in English and German (`of`/`von`, `as`/`als`, `sum`/`summe` …)
- Exact decimal arithmetic (40 significant digits, round half up): `0,1 + 0,2 - 0,3` is `0`, not a float residue
- Number format English by default (`1,234.56`); frontmatter `locale: de` switches to German (`1.234,56`, function arguments separated with `;`).
