#!/usr/bin/env node
// Writes apps/web/src/themes/omarchy.json and OMARCHY-LICENSE from the Omarchy repo
// (https://github.com/omacom/omarchy, MIT) at a pinned commit. Run by hand when the
// themes should be updated; CI never downloads anything.
//
//   node apps/web/scripts/omarchy-themes.mjs [commit]
//
// Each theme: { id, name, mode: 'dark' | 'light', colors: { <KEYS below that the theme has> } }.
// A theme is light if colors.toml has `mode = "light"` or the folder has `light.mode`.

import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = 'omacom/omarchy';
const COMMIT = process.argv[2] ?? '1c7bfcc439e880ccad1879388d4dfaa17929e7a4'; // quattro, 2026-12-04
const OUT = join(dirname(fileURLToPath(import.meta.url)), '../src/themes');

// the colour keys of Omarchy's colors.toml (quattro); other keys (splash_*, hyprland_*, icon_mark …) are ignored
const KEYS = [
  'accent', 'selection', 'muted',
  'background', 'dark_background', 'darker_background', 'lighter_background',
  'foreground', 'dark_foreground', 'light_foreground', 'bright_foreground',
  'red', 'yellow', 'orange', 'green', 'cyan', 'blue', 'magenta', 'brown',
  'bright_red', 'bright_yellow', 'bright_green', 'bright_cyan', 'bright_blue', 'bright_magenta',
];

const raw = (path) => `https://raw.githubusercontent.com/${REPO}/${COMMIT}/${path}`;

async function get(path) {
  const res = await fetch(raw(path));
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return res.text();
}

/** `key = "value"` lines; comments and blank lines are skipped. */
function parseToml(text) {
  const out = {};
  for (const line of text.split('\n')) {
    const m = line.match(/^\s*([a-z_0-9]+)\s*=\s*"([^"]*)"\s*(#.*)?$/);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

const name = (id) =>
  id
    .split('-')
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(' ');

const listing = await fetch(`https://api.github.com/repos/${REPO}/contents/themes?ref=${COMMIT}`, {
  headers: { Accept: 'application/vnd.github+json' },
});
if (!listing.ok) throw new Error(`theme list: HTTP ${listing.status}`);
const ids = (await listing.json()).filter((e) => e.type === 'dir').map((e) => e.name);

const themes = [];
for (const id of ids) {
  const toml = await get(`themes/${id}/colors.toml`);
  if (!toml) {
    console.warn(`skipped ${id}: no colors.toml`);
    continue;
  }
  const all = parseToml(toml);
  const colors = Object.fromEntries(KEYS.filter((k) => k in all).map((k) => [k, all[k].toLowerCase()]));
  for (const [k, v] of Object.entries(colors)) {
    if (!/^#[0-9a-f]{6}$/.test(v)) throw new Error(`${id}: ${k} = ${v} is not #rrggbb`);
  }
  if (!colors.background || !colors.foreground) throw new Error(`${id}: no background/foreground`);
  const mode = all.mode;
  const light = mode === 'light' || (await get(`themes/${id}/light.mode`)) !== null;
  themes.push({ id, name: name(id), mode: light ? 'light' : 'dark', colors });
}

const license = await get('LICENSE');
await mkdir(OUT, { recursive: true });
await writeFile(
  join(OUT, 'omarchy.json'),
  JSON.stringify({ source: `https://github.com/${REPO}/tree/${COMMIT}/themes`, commit: COMMIT, themes }, null, 2) + '\n',
);
await writeFile(
  join(OUT, 'OMARCHY-LICENSE'),
  `The colour themes in omarchy.json come from Omarchy\nhttps://github.com/${REPO}, commit ${COMMIT}\n\n${license}`,
);
console.log(`${themes.length} themes (${themes.filter((t) => t.mode === 'light').length} light) from ${REPO}@${COMMIT.slice(0, 7)}`);
