// Appearance: mode (auto/light/dark), colour theme and accent. Everything is CSS variables:
// a theme is a set of token values set on <html>; removing them falls back to style.css.

export type Mode = 'auto' | 'light' | 'dark';
export type Tokens = Record<string, string>;
export type ColourTheme = { name: string; light: Tokens; dark: Tokens };
export type Settings = {
  mode: Mode;
  theme: string;
  accent: string | null;
  font: 'sans' | 'serif' | 'mono';
  size: number;
  spacing: 'compact' | 'normal' | 'relaxed';
  minimap: boolean;
};

export const APPEARANCE_KEY = 'kalkuel:appearance';
const OLD_THEME_KEY = 'kalkuel:theme';

export const DEFAULTS: Settings = { mode: 'auto', theme: 'kalkuel', accent: null, font: 'sans', size: 16, spacing: 'normal', minimap: true };

/** `kalkuel` = the values in style.css (no overrides). */
export const THEMES: Record<string, ColourTheme> = {
  kalkuel: { name: 'Kalkül', light: {}, dark: {} },
  sepia: {
    name: 'Sepia',
    light: {
      bg: '#f4ecd8', bar: 'rgb(244 236 216 / 0.82)', panel: '#fbf5e6', ledger: '#ece2c9', 'ledger-rule': '#dccfae',
      text: '#433422', heading: '#2a1f12', muted: '#86745a', faint: '#b3a283', border: '#e0d4b6', 'border-strong': '#cfc09b',
      hover: '#ebe0c4', accent: '#8a5a1c', 'accent-soft': '#ecd9b5', result: '#7a4e12', 'result-bg': '#eddcb9',
      selection: '#e3cf9f', 'on-accent': '#ffffff',
    },
    dark: {
      bg: '#231c14', bar: 'rgb(35 28 20 / 0.82)', panel: '#2b2218', ledger: '#1f1912', 'ledger-rule': '#3a2f21',
      text: '#e3d5bb', heading: '#f6ead2', muted: '#a39073', faint: '#6b5d48', border: '#3a2f21', 'border-strong': '#4d3f2b',
      hover: '#31271b', accent: '#e0a458', 'accent-soft': '#3d2e18', result: '#e8b068', 'result-bg': '#3a2c18',
      selection: '#4a3a22', 'on-accent': '#231c14',
    },
  },
  nord: {
    name: 'Nord',
    light: {
      bg: '#eceff4', bar: 'rgb(236 239 244 / 0.82)', panel: '#f8f9fb', ledger: '#e5e9f0', 'ledger-rule': '#d8dee9',
      text: '#2e3440', heading: '#1c212b', muted: '#6b7488', faint: '#a7b0c0', border: '#d8dee9', 'border-strong': '#c3cbd9',
      hover: '#e1e6ee', accent: '#3f6592', 'accent-soft': '#d5e1f0', result: '#2f5d8a', 'result-bg': '#dbe6f3',
      selection: '#cfdcee', 'on-accent': '#ffffff',
    },
    dark: {
      bg: '#2e3440', bar: 'rgb(46 52 64 / 0.82)', panel: '#3b4252', ledger: '#2a303b', 'ledger-rule': '#434c5e',
      text: '#d8dee9', heading: '#eceff4', muted: '#929bb0', faint: '#5e6a82', border: '#434c5e', 'border-strong': '#4c566a',
      hover: '#3b4252', accent: '#88c0d0', 'accent-soft': '#35495a', result: '#88c0d0', 'result-bg': '#354252',
      selection: '#434c5e', 'on-accent': '#2e3440',
    },
  },
  solarized: {
    name: 'Solarized',
    light: {
      bg: '#fdf6e3', bar: 'rgb(253 246 227 / 0.82)', panel: '#fffbee', ledger: '#eee8d5', 'ledger-rule': '#e0d9c0',
      text: '#586e75', heading: '#073642', muted: '#7a8d92', faint: '#a9b1ae', border: '#e6dfc8', 'border-strong': '#d3cbb0',
      hover: '#f1ead4', accent: '#268bd2', 'accent-soft': '#dbe9ee', result: '#1d6b8f', 'result-bg': '#e3eef0',
      selection: '#d9e6ea', 'on-accent': '#ffffff',
    },
    dark: {
      bg: '#002b36', bar: 'rgb(0 43 54 / 0.82)', panel: '#073642', ledger: '#00252e', 'ledger-rule': '#0f4350',
      text: '#93a1a1', heading: '#eee8d5', muted: '#7c9096', faint: '#586e75', border: '#0f4350', 'border-strong': '#1d5563',
      hover: '#073642', accent: '#2aa198', 'accent-soft': '#0b4650', result: '#4fc4b9', 'result-bg': '#06404a',
      selection: '#1d5563', 'on-accent': '#002b36',
    },
  },
  contrast: {
    name: 'High contrast',
    light: {
      bg: '#ffffff', bar: 'rgb(255 255 255 / 0.9)', panel: '#ffffff', ledger: '#f0f0f0', 'ledger-rule': '#000000',
      text: '#000000', heading: '#000000', muted: '#3d3d3d', faint: '#6b6b6b', border: '#6b6b6b', 'border-strong': '#000000',
      hover: '#e6e6e6', accent: '#0036b3', 'accent-soft': '#cfdcff', result: '#00461c', 'result-bg': '#e0f2e6',
      selection: '#b3d1ff', 'on-accent': '#ffffff',
    },
    dark: {
      bg: '#000000', bar: 'rgb(0 0 0 / 0.9)', panel: '#0a0a0a', ledger: '#0a0a0a', 'ledger-rule': '#ffffff',
      text: '#ffffff', heading: '#ffffff', muted: '#cfcfcf', faint: '#9a9a9a', border: '#9a9a9a', 'border-strong': '#ffffff',
      hover: '#262626', accent: '#ffd60a', 'accent-soft': '#3d3300', result: '#7dffa8', 'result-bg': '#003d1a',
      selection: '#1a4fa0', 'on-accent': '#000000',
    },
  },
};

export const PRESETS: { id: string; name: string; colour: string }[] = [
  { id: 'green', name: 'Green', colour: '#1f7a4d' },
  { id: 'blue', name: 'Blue', colour: '#2f6fdb' },
  { id: 'purple', name: 'Purple', colour: '#7b3fb5' },
  { id: 'red', name: 'Red', colour: '#c0392b' },
  { id: 'orange', name: 'Orange', colour: '#c76a00' },
  { id: 'graphite', name: 'Graphite', colour: '#5b5f66' },
];

const MODE_ICONS: Record<Mode, string> = {
  auto: '<circle cx="8" cy="8" r="5.75"/><path d="M8 2.25v11.5A5.75 5.75 0 0 0 8 2.25z" fill="currentColor"/>',
  light:
    '<circle cx="8" cy="8" r="2.75"/><path d="M8 1.25v1.5M8 13.25v1.5M1.25 8h1.5M13.25 8h1.5M3.2 3.2l1.06 1.06M11.74 11.74l1.06 1.06M3.2 12.8l1.06-1.06M11.74 4.26l1.06-1.06"/>',
  dark: '<path d="M13.5 9.6A5.75 5.75 0 1 1 6.4 2.5a4.5 4.5 0 0 0 7.1 7.1z"/>',
};
const MODE_LABELS: Record<Mode, string> = { auto: 'Auto', light: 'Light', dark: 'Dark' };

// ---------------------------------------------------------------------------
// Settings

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function loadSettings(): Settings {
  const s: Settings = { ...DEFAULTS };
  const raw = read(APPEARANCE_KEY);
  if (raw !== null) {
    try {
      const o = JSON.parse(raw) as Partial<Settings>;
      if (o.mode === 'auto' || o.mode === 'light' || o.mode === 'dark') s.mode = o.mode;
      if (typeof o.theme === 'string' && o.theme in THEMES) s.theme = o.theme;
      if (typeof o.accent === 'string' && CSS.supports('color', o.accent)) s.accent = o.accent;
      if (o.font === 'sans' || o.font === 'serif' || o.font === 'mono') s.font = o.font;
      if (typeof o.size === 'number' && o.size >= 12 && o.size <= 24) s.size = Math.round(o.size);
      if (o.spacing === 'compact' || o.spacing === 'normal' || o.spacing === 'relaxed') s.spacing = o.spacing;
      if (typeof o.minimap === 'boolean') s.minimap = o.minimap;
    } catch {
      /* broken → defaults */
    }
    return s;
  }
  const old = read(OLD_THEME_KEY);
  if (old === 'light' || old === 'dark') s.mode = old;
  if (old !== null) {
    try {
      localStorage.removeItem(OLD_THEME_KEY);
    } catch {
      /* storage unavailable */
    }
    save(s);
  }
  return s;
}

function save(s: Settings) {
  try {
    localStorage.setItem(APPEARANCE_KEY, JSON.stringify(s));
  } catch {
    /* storage unavailable */
  }
}

// ---------------------------------------------------------------------------
// Applying

const ACCENT_TOKENS = ['accent', 'accent-soft', 'result', 'result-bg'];
let applied: string[] = [];
const FONTS: Record<Settings['font'], { name: string; css: string }> = {
  sans: { name: 'Sans', css: 'var(--sans)' },
  serif: { name: 'Serif', css: 'ui-serif, Georgia, serif' },
  mono: { name: 'Mono', css: 'var(--mono)' },
};
const SPACINGS: Record<Settings['spacing'], { name: string; line: string }> = {
  compact: { name: 'Compact', line: '1.45' },
  normal: { name: 'Normal', line: '1.7' },
  relaxed: { name: 'Relaxed', line: '1.95' },
};
export const MIN_SIZE = 12;
export const MAX_SIZE = 24;

/** Sets the theme's tokens (and the accent) on <html>, and the mode as data-theme / colour-scheme. */
export function apply(s: Settings) {
  const root = document.documentElement;
  if (s.mode === 'auto') delete root.dataset.theme;
  else root.dataset.theme = s.mode;
  for (const name of applied) root.style.removeProperty(`--${name}`);
  const t = THEMES[s.theme] ?? THEMES.kalkuel;
  const vars: Tokens = {};
  const names = new Set([...Object.keys(t.light), ...Object.keys(t.dark)]);
  for (const n of names) if (t.light[n] && t.dark[n]) vars[n] = `light-dark(${t.light[n]}, ${t.dark[n]})`;
  if (s.accent) {
    const a = s.accent;
    vars.accent = `light-dark(${a}, color-mix(in oklab, ${a}, white 35%))`;
    vars['accent-soft'] = 'color-mix(in oklab, var(--accent) 18%, var(--bg))';
    vars.result = `light-dark(color-mix(in oklab, ${a}, black 12%), color-mix(in oklab, ${a}, white 40%))`;
    vars['result-bg'] = 'color-mix(in oklab, var(--accent) 14%, var(--bg))';
  }
  root.style.setProperty('--editor-font', FONTS[s.font].css);
  root.style.setProperty('--editor-size', `${s.size}px`);
  root.style.setProperty('--editor-line', SPACINGS[s.spacing].line);
  applied = Object.keys(vars);
  for (const [n, v] of Object.entries(vars)) root.style.setProperty(`--${n}`, v);
}

// ---------------------------------------------------------------------------
// State, button and popover

let settings = loadSettings();
let pop: HTMLElement | null = null;

export const current = () => settings;

function renderButton() {
  const btn = document.getElementById('btn-theme')!;
  btn.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true">${MODE_ICONS[settings.mode]}</svg><span class="label">${MODE_LABELS[settings.mode]}</span>`;
  const label = `Appearance: ${MODE_LABELS[settings.mode]}, ${THEMES[settings.theme].name}`;
  btn.setAttribute('aria-label', label);
  btn.setAttribute('aria-haspopup', 'dialog');
  btn.title = label;
}

export function update(patch: Partial<Settings>) {
  settings = { ...settings, ...patch };
  save(settings);
  apply(settings);
  renderButton();
  if (pop) renderPopover();
}

export function setMode(mode: Mode) {
  update({ mode });
}

/** Size step (+1/−1) or reset (0 → 16 px); stops at 12 and 24. */
export function zoom(step: number) {
  const size = step === 0 ? DEFAULTS.size : Math.min(MAX_SIZE, Math.max(MIN_SIZE, settings.size + step));
  if (size !== settings.size) update({ size });
}

export function nextTheme() {
  const ids = Object.keys(THEMES);
  update({ theme: ids[(ids.indexOf(settings.theme) + 1) % ids.length] });
}

function swatch(tokens: Tokens, fallback: string) {
  return tokens.bg ?? fallback;
}

function renderPopover() {
  if (!pop) return;
  const mk = (label: string, on: boolean, attrs: string) =>
    `<button type="button" aria-pressed="${on}" ${attrs}>${label}</button>`;
  const modes = (Object.keys(MODE_LABELS) as Mode[]).map((m) => mk(MODE_LABELS[m], settings.mode === m, `data-mode="${m}"`)).join('');
  const themes = Object.entries(THEMES)
    .map(([id, t]) => {
      const l = t.light, d = t.dark;
      const prev = (k: Tokens, bg: string, fg: string) =>
        `<span class="ap-prev" style="background:${k.bg ?? bg};color:${k.result ?? fg}">Aa<i style="background:${k.accent ?? fg}"></i></span>`;
      return `<button type="button" class="ap-theme" aria-pressed="${settings.theme === id}" data-theme-id="${id}">${prev(l, '#f7f5f0', '#1b7046')}${prev(d, '#161618', '#6fd39c')}<span>${t.name}</span></button>`;
    })
    .join('');
  const swatches = PRESETS.map(
    (p) =>
      `<button type="button" class="ap-swatch" aria-pressed="${settings.accent?.toLowerCase() === p.colour}" data-accent="${p.colour}" title="${p.name}" aria-label="${p.name}" style="background:${p.colour}"></button>`,
  ).join('');
  const picked = settings.accent && /^#[0-9a-f]{6}$/i.test(settings.accent) ? settings.accent : '#1f7a4d';
  const fonts = (Object.keys(FONTS) as Settings['font'][])
    .map((f) => `<button type="button" aria-pressed="${settings.font === f}" data-font="${f}" style="font-family:${FONTS[f].css}">${FONTS[f].name}</button>`)
    .join('');
  const spacings = (Object.keys(SPACINGS) as Settings['spacing'][])
    .map((k) => mk(SPACINGS[k].name, settings.spacing === k, `data-spacing="${k}"`))
    .join('');
  pop.innerHTML = `
    <div class="ap-title">Appearance</div>
    <div class="ap-label">Mode</div><div class="ap-row ap-modes">${modes}</div>
    <div class="ap-label">Theme</div><div class="ap-themes">${themes}</div>
    <div class="ap-label">Accent</div>
    <div class="ap-row ap-accents">${swatches}<input type="color" id="ap-picker" value="${picked}" aria-label="Pick an accent colour" />
    ${mk('Theme default', settings.accent === null, 'data-accent=""')}</div>
    <div class="ap-label">Font</div><div class="ap-row ap-fonts">${fonts}</div>
    <div class="ap-label">Size</div>
    <div class="ap-row ap-size"><button type="button" data-zoom="-1" aria-label="Smaller">−</button><output>${settings.size} px</output><button type="button" data-zoom="1" aria-label="Bigger">+</button></div>
    <div class="ap-label">Line spacing</div><div class="ap-row ap-spacings">${spacings}</div>`;
  void swatch;
}

function closePopover() {
  pop?.remove();
  pop = null;
  document.removeEventListener('mousedown', outside, true);
  document.removeEventListener('keydown', onKey, true);
}
function outside(e: MouseEvent) {
  const t = e.target as Node;
  if (pop && !pop.contains(t) && !document.getElementById('btn-theme')!.contains(t)) closePopover();
}
function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    e.stopPropagation();
    closePopover();
    document.getElementById('btn-theme')!.focus();
  }
}

export function togglePopover(open = !pop) {
  if (!open) return closePopover();
  if (pop) return;
  pop = document.createElement('div');
  pop.id = 'appearance';
  pop.className = 'popover';
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-label', 'Appearance');
  document.body.append(pop);
  renderPopover();
  const r = document.getElementById('btn-theme')!.getBoundingClientRect();
  pop.style.top = `${r.bottom + 6}px`;
  pop.style.right = `${Math.max(8, window.innerWidth - r.right)}px`;
  pop.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button');
    if (!b) return;
    if (b.dataset.mode) update({ mode: b.dataset.mode as Mode });
    else if (b.dataset.themeId) update({ theme: b.dataset.themeId });
    else if (b.dataset.font) update({ font: b.dataset.font as Settings['font'] });
    else if (b.dataset.spacing) update({ spacing: b.dataset.spacing as Settings['spacing'] });
    else if (b.dataset.zoom) zoom(Number(b.dataset.zoom));
    else if (b.dataset.accent !== undefined) update({ accent: b.dataset.accent || null });
  });
  pop.addEventListener('input', (e) => {
    const el = e.target as HTMLInputElement;
    if (el.id === 'ap-picker') {
      settings = { ...settings, accent: el.value };
      save(settings);
      apply(settings); // no re-render: the picker stays open
    }
  });
  document.addEventListener('mousedown', outside, true);
  document.addEventListener('keydown', onKey, true);
}

/** Applies the saved settings and wires the Theme button. */
export function initAppearance() {
  apply(settings);
  renderButton();
  document.getElementById('btn-theme')!.addEventListener('click', () => togglePopover());
}
