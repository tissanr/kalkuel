# Kalkül

A Markdown editor that calculates – notes and calculations in one document, inspired by Numi. Prototype. Specification: [SPEC.md](SPEC.md). Next up: [ROADMAP.md](ROADMAP.md). What was built when, and in which release: [CHANGELOG.md](CHANGELOG.md).

```bash
npm install
npm run dev        # editor at http://localhost:5173
npm test           # engine tests
npm run test:e2e   # browser tests (Playwright); also writes screenshots to apps/web/shots/
npm run ci         # typecheck + all tests, same as GitHub CI
npm run build      # production build to apps/web/dist
```

## Structure

- `packages/engine` – calculation engine without UI (lexer, parser, units, currencies, Markdown line detection)
- `apps/web` – editor (Vite + CodeMirror 6) with live preview, result column, autocompletion, light/dark theme

- `apps/cli` – the `kalkuel` command (see below)
- `apps/desktop` – the desktop app: Tauri 2 around the `apps/web` build (see below)

## Command line

```bash
npm run build -w @kalkuel/cli      # builds apps/cli/dist/kalkuel.mjs
kalkuel '19.99 € * 3'              # → €59.97
kalkuel budget.md                  # prints the document with results after each line (" → ")
cat notes.md | kalkuel --json      # results as JSON
```

Options: `--json`, `--locale en|de`, `--offline` (no effect yet), `--help`, `--version`. Exit codes: 0 ok, 1 calculation error (expression), 2 usage error or missing file. See SPEC.md, "Command line".

## Desktop app

Needs Rust and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) (on Linux: WebKitGTK 4.1).

```bash
npm run desktop:dev                   # app window with the Vite dev server (hot reload)
npm run desktop:build                 # release bundle in apps/desktop/src-tauri/target/release/bundle
npm run desktop:build -- --no-bundle  # only the binary (kalkuel-desktop); extra arguments go to `tauri build`
npm run desktop:check                 # cargo fmt --check, clippy, cargo test (part of npm run ci)
```

## What gets calculated

- Every line that reads entirely as a calculation (prose is ignored); `Label: expression` and list items work too
- Every line in ```` ```calc ```` blocks
- Inline in text: `` `= expression` ``
- Variables (`rate = 95 €/h`), `prev`, `sum`/`total`, `avg` (up to the last blank line/heading)
- Percentages (`20 % of 150`, `+ 19 %`, `5 % off`, `50 as % of 200`), units, currencies (ECB rates), `in hex/bin`
- Keywords in English and German (`of`/`von`, `as`/`als`, `sum`/`summe` …)
- Exact decimal arithmetic (40 significant digits, round half up): `0,1 + 0,2 - 0,3` is `0`, not a float residue
- Number format English by default (`1,234.56`); frontmatter `locale: de` switches to German (`1.234,56`, function arguments separated with `;`).
