// Appearance: mode (auto/light/dark), colour theme and accent. Everything is CSS variables:
// a theme is a set of token values set on <html>; removing them falls back to style.css.
import { inTauri, invoke } from './files';
import omarchyData from './themes/omarchy.json';
import { deleteThemeRow, putThemeRow, themeRows } from './store';

export type Mode = 'auto' | 'light' | 'dark';
export type Tokens = Record<string, string>;
/** `only`: a theme with one mode; choosing it sets that mode. `group`: where the popover lists it. */
export type ColourTheme = { name: string; light: Tokens; dark: Tokens; only?: 'light' | 'dark'; group?: 'omarchy' };
export type Settings = {
  mode: Mode;
  theme: string;
  accent: string | null;
  font: 'sans' | 'serif' | 'mono';
  size: number;
  spacing: 'compact' | 'normal' | 'relaxed';
  minimap: boolean;
  toolbar: Toolbar;
};
export type Toolbar = 'always' | 'reveal' | 'off';

export const APPEARANCE_KEY = 'kalkuel:appearance';
const OLD_THEME_KEY = 'kalkuel:theme';

/** The desktop app starts with the toolbar in Reveal (hidden while you write); the browser with Always. */
export const DEFAULTS: Settings = { mode: 'auto', theme: 'kalkuel', accent: null, font: 'sans', size: 16, spacing: 'normal', minimap: true, toolbar: inTauri ? 'reveal' : 'always' };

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

// ---------------------------------------------------------------------------
// Omarchy themes: colors.toml → tokens (one mapping for the built-in themes, imports and the system theme)

type RGB = [number, number, number];
const toRgb = (h: string): RGB => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB;
const toHex = (c: RGB) => '#' + c.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('');
/** `a` with `share` (0–1) of `b` mixed in (sRGB). */
const mix = (a: string, b: string, share: number) => {
  const [x, y] = [toRgb(a), toRgb(b)];
  return toHex(x.map((v, i) => v + (y[i] - v) * share) as RGB);
};
/** `c` with the given opacity, for backgrounds that must let what lies behind them show through. */
const veil = (c: string, alpha: number) => `rgb(${toRgb(c).join(' ')} / ${alpha})`;
const lum = (h: string) => {
  const [r, g, b] = toRgb(h).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: string, b: string) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
/** Moves `c` towards `target` in small steps until it reaches 4.5 : 1 on `bg`. */
function legible(c: string, bg: string, target: string, min = 4.5) {
  for (let i = 0; i < 40 && ratio(c, bg) < min; i++) c = mix(c, target, 0.08);
  return c;
}

const HEX = /^#[0-9a-f]{6}$/i;
const COLOUR_KEYS = [
  'accent', 'selection', 'muted', 'background', 'dark_background', 'darker_background', 'lighter_background',
  'foreground', 'dark_foreground', 'light_foreground', 'bright_foreground', 'red', 'yellow', 'orange', 'green',
  'cyan', 'blue', 'magenta', 'brown', 'cursor', 'selection_foreground', 'selection_background',
  ...Array.from({ length: 16 }, (_, i) => `color${i}`),
];

/** Omarchy's colors.toml: `key = "value"` lines, comments and blank lines. */
export function parseColors(text: string): { colors: Record<string, string>; mode: string | null } | { error: string } {
  const colors: Record<string, string> = {};
  let mode: string | null = null;
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || line.startsWith('#')) continue;
    const m = /^([A-Za-z_][\w-]*)\s*=\s*"([^"\n]*)"\s*(#.*)?$/.exec(line);
    if (!m) return { error: `line ${i + 1} is not key = "value"` };
    if (m[1] === 'mode') mode = m[2];
    else if (COLOUR_KEYS.includes(m[1])) {
      if (!HEX.test(m[2])) return { error: `"${m[1]}" is not a #rrggbb colour` };
      colors[m[1]] = m[2].toLowerCase();
    }
  }
  if (!colors.background || !colors.foreground) return { error: 'needs "background" and "foreground"' };
  return { colors, mode };
}

/** Omarchy colours (new or old key set) → tokens for one mode. Text and result always reach 4.5 : 1. */
export function fromOmarchy(input: Record<string, string>, mode: 'light' | 'dark'): Tokens {
  const c = { ...input };
  const bg = c.background;
  let fg = c.foreground;
  // old key set (terminal colours) → new one
  c.red ??= c.color1;
  c.green ??= c.color2;
  c.yellow ??= c.color3;
  c.blue ??= c.color4;
  c.magenta ??= c.color5;
  c.cyan ??= c.color6;
  c.muted ??= c.color8;
  c.selection ??= c.selection_background;
  const muted = c.muted ?? mix(bg, fg, 0.45);
  const accent = c.accent ?? c.blue ?? fg;
  const panel = c.lighter_background ?? mix(bg, fg, 0.06);
  const ledger = c.dark_background ?? mix(bg, fg, 0.03);
  const extreme = mode === 'dark' ? '#ffffff' : '#000000';
  fg = legible(fg, bg, extreme);
  const green = c.green ?? accent;
  const resultBg = mix(bg, green, 0.14);
  const result = legible(green, resultBg, extreme);
  const t: Tokens = {
    bg,
    bar: `rgb(${toRgb(bg).join(' ')} / 0.82)`,
    panel,
    ledger,
    'ledger-rule': mix(ledger, fg, 0.12),
    text: fg,
    heading: c.bright_foreground ?? fg,
    muted: legible(c.dark_foreground ?? mix(bg, fg, 0.6), bg, extreme, 3), // secondary text and icons stay visible
    faint: mix(muted, bg, 0.4),
    border: mix(bg, muted, 0.35),
    'border-strong': mix(bg, muted, 0.6),
    hover: mix(bg, fg, 0.07),
    accent,
    'accent-soft': mix(bg, accent, 0.18),
    result,
    'result-bg': resultBg,
    error: c.red ?? mix(bg, '#ff0000', 0.7),
    'error-bg': mix(bg, c.red ?? '#ff0000', 0.12),
    number: c.yellow ?? accent,
    unit: c.blue ?? accent,
    variable: c.magenta ?? accent,
    keyword: c.cyan ?? accent,
    // Line backgrounds stay translucent: CodeMirror draws the selection behind the lines,
    // so an opaque colour here would hide it on the current line and in code blocks.
    'code-bg': veil(fg, 0.06),
    'active-line': veil(fg, 0.04),
    selection: c.selection ?? mix(bg, accent, 0.25),
    'on-accent': ratio('#ffffff', accent) >= ratio('#000000', accent) ? '#ffffff' : '#000000',
  };
  return t;
}

/** A theme that has one mode only: both halves hold the same colours. */
function singleMode(name: string, colors: Record<string, string>, mode: 'light' | 'dark'): ColourTheme {
  const t = fromOmarchy(colors, mode);
  return { name, light: t, dark: t, only: mode };
}

type OmarchyEntry = { id: string; name: string; mode: 'light' | 'dark'; colors: Record<string, string> };
const OMARCHY_PREFIX = 'omarchy-';

function builtInOmarchy(entries: OmarchyEntry[]): Record<string, ColourTheme> {
  const out: Record<string, ColourTheme> = {};
  const byId = new Map(entries.map((e) => [e.id, e]));
  const pairOf = (e: OmarchyEntry) => (e.mode === 'light' ? byId.get(e.id.replace(/-(latte|light)$/, '')) : undefined);
  for (const e of entries) {
    const base = pairOf(e);
    if (base && base !== e && base.mode === 'dark') continue; // joins its dark theme below
    const light = entries.find((l) => l !== e && pairOf(l) === e);
    out[OMARCHY_PREFIX + e.id] = light
      ? { name: e.name, light: fromOmarchy(light.colors, 'light'), dark: fromOmarchy(e.colors, 'dark'), group: 'omarchy' }
      : { ...singleMode(e.name, e.colors, e.mode), group: 'omarchy' };
  }
  return out;
}
Object.assign(THEMES, builtInOmarchy(omarchyData.themes as OmarchyEntry[]));

// ---------------------------------------------------------------------------
// Own themes: JSON files, checked strictly because their text ends up in the page's CSS.

/** The colour tokens of `:root` in style.css (without `--`): the only names a theme file may set. */
export const TOKEN_NAMES = [
  'bg', 'bar', 'panel', 'ledger', 'ledger-rule', 'text', 'heading', 'muted', 'faint', 'border', 'border-strong', 'hover',
  'accent', 'accent-soft', 'result', 'result-bg', 'error', 'error-bg', 'number', 'unit', 'variable', 'keyword', 'code-bg',
  'active-line', 'selection', 'on-accent',
];
export const MAX_THEME_BYTES = 64 * 1024;
const FORBIDDEN_IN_VALUE = /[;{}\\]|url\(|var\(|\/\*/i;

export type Checked = { theme: ColourTheme } | { error: string };

function checkTokens(where: string, o: unknown): Tokens | string {
  if (typeof o !== 'object' || o === null || Array.isArray(o)) return `"${where}" must be an object of colours`;
  const out: Tokens = {};
  for (const [k, v] of Object.entries(o)) {
    if (!TOKEN_NAMES.includes(k)) return `unknown token "${k}" in "${where}"`;
    if (typeof v !== 'string' || v.length > 200 || FORBIDDEN_IN_VALUE.test(v) || !CSS.supports('color', v)) {
      return `"${k}" in "${where}" is not a valid colour`;
    }
    out[k] = v;
  }
  return out;
}

/** An Omarchy colors.toml as an own theme (one mode: from `mode`, else from the background). */
function checkToml(name: string, text: string): Checked {
  if (new TextEncoder().encode(text).length > MAX_THEME_BYTES) return { error: 'larger than 64 KB' };
  const p = parseColors(text);
  if ('error' in p) return p;
  const mode = p.mode === 'light' || p.mode === 'dark' ? p.mode : lum(p.colors.background) > 0.4 ? 'light' : 'dark';
  return { theme: singleMode(name, p.colors, mode) };
}

/** The check for own theme files (desktop and browser): JSON or Omarchy colors.toml. */
export function checkFile(file: string, text: string): Checked {
  return /\.toml$/i.test(file) ? checkToml(file.replace(/\.toml$/i, ''), text) : checkTheme(text);
}

/** The one check for JSON theme files (desktop and browser): text of a file → theme, or why not. */
export function checkTheme(text: string): Checked {
  if (new TextEncoder().encode(text).length > MAX_THEME_BYTES) return { error: 'larger than 64 KB' };
  let o: unknown;
  try {
    o = JSON.parse(text);
  } catch {
    return { error: 'not valid JSON' };
  }
  if (typeof o !== 'object' || o === null || Array.isArray(o)) return { error: 'must be a JSON object' };
  const f = o as Record<string, unknown>;
  for (const k of Object.keys(f)) if (!['name', 'light', 'dark'].includes(k)) return { error: `unknown key "${k}"` };
  if (typeof f.name !== 'string' || !f.name.trim() || f.name.length > 60) return { error: 'needs a "name" (1–60 characters)' };
  if (f.light === undefined && f.dark === undefined) return { error: 'needs "light" or "dark" colours' };
  const theme: ColourTheme = { name: f.name.trim(), light: {}, dark: {} };
  for (const mode of ['light', 'dark'] as const) {
    if (f[mode] === undefined) continue;
    const t = checkTokens(mode, f[mode]);
    if (typeof t === 'string') return { error: t };
    theme[mode] = t;
  }
  return { theme };
}

export type OwnTheme = { id: string; file: string; theme: ColourTheme };
export type Rejected = { file: string; error: string };
let own: OwnTheme[] = [];
let rejected: Rejected[] = [];

const SYSTEM_ID = 'omarchy-system';
/** Desktop on Omarchy Linux: the active Omarchy theme (null: not available). */
let system: ColourTheme | null = null;
const isBuiltIn = (id: string) => Object.hasOwn(THEMES, id) || id === SYSTEM_ID;
const themeOf = (id: string): ColourTheme | undefined =>
  id === SYSTEM_ID ? (system ?? undefined) : isBuiltIn(id) ? THEMES[id] : own.find((t) => t.id === id)?.theme;
const themeIds = () => [...(system ? [SYSTEM_ID] : []), ...Object.keys(THEMES), ...own.map((t) => t.id)];
/** The mode in effect: a one-mode theme decides it. */
const modeOf = (s: Settings): Mode => themeOf(s.theme)?.only ?? s.mode;

/** If the active theme is gone, the default theme; otherwise show the current state. */
let ownLoaded = false; // before that, an unknown theme may still be an own theme that is not read yet
function reconcile() {
  if (ownLoaded && !themeOf(settings.theme)) update({ theme: DEFAULTS.theme });
  else {
    apply(settings);
    renderButton();
    if (pop) renderPopover();
  }
}

/** Checks theme files (`file` = file name with `.json`); good ones become own themes, bad ones are listed as rejected. */
function setOwn(files: { file: string; text: string }[], extraRejected: Rejected[] = []) {
  own = [];
  ownLoaded = true;
  rejected = [...extraRejected];
  for (const { file, text } of files) {
    const id = file.replace(/\.(json|toml)$/i, '');
    const c = checkFile(file, text);
    if ('error' in c) rejected.push({ file, error: c.error });
    else if (isBuiltIn(id) || own.some((t) => t.id === id)) rejected.push({ file, error: 'the name is already taken by another theme' });
    else own.push({ id, file, theme: c.theme });
  }
  reconcile();
}

/** Desktop on Omarchy Linux: reads the active Omarchy theme. Nothing elsewhere. */
async function loadSystem() {
  if (!inTauri) return;
  const o = (await invoke('omarchy_themes')) as { present: boolean; active: { mode: string; toml: string } | null };
  let next: ColourTheme | null = null;
  const p = o.present && o.active ? parseColors(o.active.toml) : null;
  if (p && !('error' in p)) next = singleMode('Omarchy (system)', p.colors, o.active!.mode === 'light' ? 'light' : 'dark');
  if (JSON.stringify(next) !== JSON.stringify(system)) {
    system = next;
    // on Omarchy, Omarchy (system) is the default theme; it is stored with the next change
    if (system && !themeChosen) settings = { ...settings, theme: SYSTEM_ID };
    reconcile();
  }
  if (system) themeChosen = true;
}

/** Desktop: the files in `<documents folder>/Themes`. Browser: the imported themes in IndexedDB. */
async function loadOwn() {
  if (inTauri) {
    const files = (await invoke('themes_list')) as { file: string; text: string }[];
    setOwn(files);
  } else {
    const rows = await themeRows();
    setOwn(rows.map((r) => ({ file: r.file, text: r.text })), rejectedThisSession);
  }
}
let rejectedThisSession: Rejected[] = [];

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

/**
 * Whether the stored settings name a colour theme. Without one, the desktop on Omarchy starts with
 * Omarchy (system) instead of the default theme (see `loadSystem`).
 */
let themeChosen = false;

export function loadSettings(): Settings {
  const s: Settings = { ...DEFAULTS };
  const raw = read(APPEARANCE_KEY);
  themeChosen = false;
  if (raw !== null) {
    try {
      const o = JSON.parse(raw) as Partial<Settings>;
      themeChosen = typeof o.theme === 'string';
      if (o.mode === 'auto' || o.mode === 'light' || o.mode === 'dark') s.mode = o.mode;
      // an own theme's file is read later; an id that is not there then falls back to the default
      if (typeof o.theme === 'string' && o.theme.length <= 200) s.theme = o.theme;
      if (typeof o.accent === 'string' && CSS.supports('color', o.accent)) s.accent = o.accent;
      if (o.font === 'sans' || o.font === 'serif' || o.font === 'mono') s.font = o.font;
      if (typeof o.size === 'number' && o.size >= 12 && o.size <= 24) s.size = Math.round(o.size);
      if (o.spacing === 'compact' || o.spacing === 'normal' || o.spacing === 'relaxed') s.spacing = o.spacing;
      if (typeof o.minimap === 'boolean') s.minimap = o.minimap;
      if (o.toolbar === 'always' || o.toolbar === 'reveal' || o.toolbar === 'off') s.toolbar = o.toolbar;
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

/** style.css's own value of a token, read once before anything is set on <html>. */
const defaults: Tokens = {};
function defaultOf(n: string) {
  return (defaults[n] ??= getComputedStyle(document.documentElement).getPropertyValue(`--${n}`).trim());
}

/** Sets the theme's tokens (and the accent) on <html>, and the mode as data-theme / colour-scheme. */
export function apply(s: Settings) {
  const root = document.documentElement;
  if (!Object.keys(defaults).length) TOKEN_NAMES.forEach(defaultOf); // before the first override
  const mode = modeOf(s);
  if (mode === 'auto') delete root.dataset.theme;
  else root.dataset.theme = mode;
  for (const name of applied) root.style.removeProperty(`--${name}`);
  const t = themeOf(s.theme) ?? THEMES.kalkuel;
  const vars: Tokens = {};
  const names = new Set([...Object.keys(t.light), ...Object.keys(t.dark)]);
  // a token one mode leaves out keeps style.css's value for that mode (a nested light-dark() picks its own half)
  for (const n of names) vars[n] = `light-dark(${t.light[n] ?? defaultOf(n)}, ${t.dark[n] ?? defaultOf(n)})`;
  if (s.accent) {
    const a = s.accent;
    vars.accent = `light-dark(${a}, color-mix(in oklab, ${a}, white 35%))`;
    vars['accent-soft'] = 'color-mix(in oklab, var(--accent) 18%, var(--bg))';
    vars.result = `light-dark(color-mix(in oklab, ${a}, black 12%), color-mix(in oklab, ${a}, white 40%))`;
    vars['result-bg'] = 'color-mix(in oklab, var(--accent) 14%, var(--bg))';
  }
  document.body.classList.toggle('hide-minimap', !s.minimap);
  document.body.dataset.toolbar = s.toolbar;
  const tg = document.getElementById('tg-minimap') as HTMLInputElement | null;
  if (tg) tg.checked = s.minimap;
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
  const mode = modeOf(settings);
  btn.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true">${MODE_ICONS[mode]}</svg><span class="label">${MODE_LABELS[mode]}</span>`;
  const label = `Appearance: ${MODE_LABELS[mode]}, ${(themeOf(settings.theme) ?? THEMES.kalkuel).name}`;
  btn.setAttribute('aria-label', label);
  btn.setAttribute('aria-haspopup', 'dialog');
  btn.title = label;
}

export function update(patch: Partial<Settings>) {
  if ('theme' in patch) themeChosen = true;
  settings = { ...settings, ...patch };
  save(settings);
  apply(settings);
  renderButton();
  refresh();
}

const listeners: (() => void)[] = [];
/** Called after every change of the settings (the settings page redraws). */
export const onChange = (fn: () => void) => void listeners.push(fn);
function refresh() {
  if (pop) renderPopover();
  listeners.forEach((f) => f());
}

/** All themes the user can pick (for the command palette). */
export const themeChoices = () => themeIds().map((id) => ({ id, name: themeOf(id)!.name }));

/** Choosing a mode while a one-mode theme is active goes back to the default theme. */
export function setMode(mode: Mode) {
  if (themeOf(settings.theme)?.only && themeOf(settings.theme)!.only !== mode) update({ mode, theme: DEFAULTS.theme });
  else update({ mode });
}

/** Choosing a one-mode theme sets that mode. */
export function chooseTheme(id: string) {
  update({ theme: id, ...(themeOf(id)?.only ? { mode: themeOf(id)!.only } : {}) });
}

/** Size step (+1/−1) or reset (0 → 16 px); stops at 12 and 24. */
export function zoom(step: number) {
  const size = step === 0 ? DEFAULTS.size : Math.min(MAX_SIZE, Math.max(MIN_SIZE, settings.size + step));
  if (size !== settings.size) update({ size });
}

export function nextTheme() {
  const ids = themeIds();
  chooseTheme(ids[(ids.indexOf(settings.theme) + 1) % ids.length]);
}

function renderPopover() {
  if (pop) renderInto(pop, true);
}

/** The controls, once for the popover and once for the settings page. */
export function renderInto(el: HTMLElement, title: boolean) {
  const mk = (label: string, on: boolean, attrs: string) =>
    `<button type="button" aria-pressed="${on}" ${attrs}>${label}</button>`;
  const fixed = themeOf(settings.theme)?.only;
  const modes = (Object.keys(MODE_LABELS) as Mode[]).map((m) => mk(MODE_LABELS[m], modeOf(settings) === m, `data-mode="${m}"`)).join('');
  const hint = fixed
    ? `<div class="ap-info ap-hint">This theme is ${fixed} only. Choosing another mode goes back to Kalkül.</div>`
    : '';
  const scrolled = el.querySelector('.ap-themes')?.scrollTop ?? 0;
  const themeButton = (id: string, t: ColourTheme) => {
    const prev = (k: Tokens, bg: string, fg: string) =>
      `<span class="ap-prev" style="background:${esc(k.bg ?? bg)};color:${esc(k.result ?? fg)}">Aa<i style="background:${esc(k.accent ?? fg)}"></i></span>`;
    const tag = t.group === 'omarchy' || id === SYSTEM_ID ? `<small class="ap-tag">${t.only ?? 'dark + light'}</small>` : '';
    return `<button type="button" class="ap-theme" aria-pressed="${settings.theme === id}" data-theme-id="${esc(id)}">${prev(t.light, '#f7f5f0', '#1b7046')}${prev(t.dark, '#161618', '#6fd39c')}<span>${esc(t.name)}</span>${tag}</button>`;
  };
  const group = (name: string, html: string) => (html ? `<div class="ap-group">${name}</div>${html}` : '');
  const all = Object.entries(THEMES);
  const builtIn =
    group('Kalkül', all.filter(([, t]) => !t.group).map(([id, t]) => themeButton(id, t)).join('')) +
    group(
      'Omarchy',
      (system ? themeButton(SYSTEM_ID, system) : '') + all.filter(([, t]) => t.group === 'omarchy').map(([id, t]) => themeButton(id, t)).join(''),
    );
  const ownList = own
    .map((o) =>
      inTauri
        ? themeButton(o.id, o.theme)
        : `<div class="ap-own">${themeButton(o.id, o.theme)}<button type="button" class="ap-del" data-remove="${esc(o.id)}" aria-label="Remove ${esc(o.theme.name)}" title="Remove">×</button></div>`,
    )
    .join('');
  const bad = rejected
    .map((r) => `<div class="ap-bad"><b>${esc(r.file)}</b> was skipped: ${esc(r.error)}</div>`)
    .join('');
  const ownActions = inTauri
    ? `${mk('Show Themes Folder', false, 'data-reveal=""')}${mk('Save Current as Theme…', false, 'data-save-open=""')}`
    : `${mk('Import Theme…', false, 'data-import=""')}<input type="file" id="ap-import" accept=".json,.toml,application/json" hidden />`;
  const saveRow = saving
    ? `<div class="ap-row ap-save"><input type="text" id="ap-save-name" value="My theme" maxlength="60" aria-label="Theme name" />${mk('Save', false, 'data-save-do=""')}</div>`
    : '';
  const themes = `${builtIn}${group('Own', ownList)}`;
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
  el.innerHTML = `
    ${title ? '<div class="ap-title">Appearance</div>' : ''}
    <div class="ap-label">Mode</div><div class="ap-row ap-modes">${modes}</div>${hint}
    <div class="ap-label">Theme</div><div class="ap-themes">${themes}</div>
    <div class="ap-row ap-ownactions">${ownActions}</div>${saveRow}${info ? `<div class="ap-info" role="status">${esc(info)}</div>` : ''}${bad}
    <div class="ap-label">Accent</div>
    <div class="ap-row ap-accents">${swatches}<input type="color" id="ap-picker" value="${picked}" aria-label="Pick an accent colour" />
    ${mk('Theme default', settings.accent === null, 'data-accent=""')}</div>
    <div class="ap-label">Font</div><div class="ap-row ap-fonts">${fonts}</div>
    <div class="ap-label">Size</div>
    <div class="ap-row ap-size"><button type="button" data-zoom="-1" aria-label="Smaller">−</button><output>${settings.size} px</output><button type="button" data-zoom="1" aria-label="Bigger">+</button></div>
    <div class="ap-label">Line spacing</div><div class="ap-row ap-spacings">${spacings}</div>`;
  // the list scrolls: keep its position, and the selected theme in view
  const list = el.querySelector<HTMLElement>('.ap-themes')!;
  list.scrollTop = scrolled;
  const sel = list.querySelector<HTMLElement>('[aria-pressed="true"]');
  if (sel && (sel.offsetTop < list.scrollTop || sel.offsetTop + sel.offsetHeight > list.scrollTop + list.clientHeight)) {
    list.scrollTop = sel.offsetTop - list.clientHeight / 2;
  }
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
let saving = false;
let info = '';

function fail(e: unknown) {
  info = e instanceof Error ? e.message : String(e);
  refresh();
}

/** Browser: a theme file picked by the user. A bad one is only listed as skipped; nothing changes. */
async function importFile(f: File) {
  const text = f.size > MAX_THEME_BYTES ? '' : await f.text();
  const c = f.size > MAX_THEME_BYTES ? { error: 'larger than 64 KB' } : checkFile(f.name, text);
  const id = f.name.replace(/\.(json|toml)$/i, '');
  if ('error' in c) rejectedThisSession = [...rejectedThisSession.filter((r) => r.file !== f.name), { file: f.name, error: c.error }];
  else if (isBuiltIn(id)) rejectedThisSession = [...rejectedThisSession, { file: f.name, error: 'the name is already taken by a built-in theme' }];
  else {
    rejectedThisSession = rejectedThisSession.filter((r) => r.file !== f.name);
    await putThemeRow({ id, file: f.name, text });
  }
  await loadOwn();
  if (!('error' in c) && !isBuiltIn(id)) chooseTheme(id);
}

async function removeOwn(id: string) {
  await deleteThemeRow(id);
  await loadOwn();
}

/** The colours as they are now (theme + accent), resolved for both modes. */
function currentColours(): { light: Tokens; dark: Tokens } {
  const probe = document.createElement('div');
  probe.style.display = 'none';
  document.body.append(probe);
  const out = { light: {} as Tokens, dark: {} as Tokens };
  for (const mode of ['light', 'dark'] as const) {
    probe.style.colorScheme = mode;
    for (const n of TOKEN_NAMES) {
      probe.style.color = `var(--${n})`;
      const v = getComputedStyle(probe).color;
      if (v && CSS.supports('color', v)) out[mode][n] = v;
    }
  }
  probe.remove();
  return out;
}

/** Desktop: writes the current colours as `<name>.json` into the Themes folder. */
async function saveCurrent(name: string) {
  const text = JSON.stringify({ name: name.trim() || 'My theme', ...currentColours() }, null, 2);
  const file = (await invoke('themes_save', { name: name.trim() || 'My theme', text })) as string;
  saving = false;
  info = `Saved as ${file}`;
  await loadOwn();
}

/** Below the Theme button, inside the window. The button sits on the right, but moves to the
 * left when the toolbar wraps: the popover lines up with whichever edge of the button keeps it
 * in the window, and scrolls if the window is too short. */
function placePopover() {
  if (!pop) return;
  const m = 8;
  const r = document.getElementById('btn-theme')!.getBoundingClientRect();
  const w = pop.offsetWidth;
  const left = r.right - w >= m ? r.right - w : r.left;
  pop.style.left = `${Math.max(m, Math.min(left, window.innerWidth - w - m))}px`;
  pop.style.top = `${r.bottom + 6}px`;
  pop.style.maxHeight = `${Math.max(120, window.innerHeight - r.bottom - 6 - m)}px`;
}

function closePopover() {
  saving = false;
  info = '';
  pop?.remove();
  pop = null;
  document.removeEventListener('mousedown', outside, true);
  document.removeEventListener('keydown', onKey, true);
  window.removeEventListener('resize', placePopover);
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
  placePopover();
  window.addEventListener('resize', placePopover);
  bindControls(pop);
  document.addEventListener('mousedown', outside, true);
  document.addEventListener('keydown', onKey, true);
}

/** Click, change and input handling of the controls in `el` (popover and settings page). */
export function bindControls(el: HTMLElement) {
  el.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button');
    if (!b) return;
    const d = b.dataset;
    if (d.import !== undefined) el.querySelector<HTMLInputElement>('#ap-import')?.click();
    else if (d.remove) void removeOwn(d.remove).catch(fail);
    else if (d.reveal !== undefined) void invoke('themes_reveal').catch(fail);
    else if (d.saveOpen !== undefined) {
      saving = true;
      refresh();
      el.querySelector<HTMLInputElement>('#ap-save-name')?.select();
    } else if (d.saveDo !== undefined) {
      const name = el.querySelector<HTMLInputElement>('#ap-save-name')?.value ?? '';
      void saveCurrent(name).catch(fail);
    } else if (b.dataset.mode) setMode(b.dataset.mode as Mode);
    else if (b.dataset.themeId) chooseTheme(b.dataset.themeId);
    else if (b.dataset.font) update({ font: b.dataset.font as Settings['font'] });
    else if (b.dataset.spacing) update({ spacing: b.dataset.spacing as Settings['spacing'] });
    else if (b.dataset.zoom) zoom(Number(b.dataset.zoom));
    else if (b.dataset.accent !== undefined) update({ accent: b.dataset.accent || null });
  });
  el.addEventListener('change', (e) => {
    const el = e.target as HTMLInputElement;
    if (el.id === 'ap-import' && el.files?.[0]) void importFile(el.files[0]).catch(fail);
  });
  el.addEventListener('input', (e) => {
    const el = e.target as HTMLInputElement;
    if (el.id === 'ap-picker') {
      settings = { ...settings, accent: el.value };
      save(settings);
      apply(settings); // no re-render: the picker stays open
    }
  });
}

/** Applies the saved settings and wires the Theme button. */
export function initAppearance() {
  apply(settings);
  renderButton();
  // the system theme first: an own theme that is not read yet must not be taken for a missing one
  const refreshSystem = () => loadSystem().catch(() => {});
  void refreshSystem().then(() => loadOwn()).catch(fail);
  if (inTauri) {
    // a theme file edited in another app, or a changed Omarchy theme, shows up when the window comes back
    window.addEventListener('focus', () => void Promise.all([refreshSystem(), loadOwn().catch(fail)]));
    setInterval(() => document.visibilityState === 'visible' && void refreshSystem(), 10_000);
    // Linux: Rust watches Omarchy's active theme and calls this right after a switch
    (window as unknown as { __kalkuelOmarchy: () => void }).__kalkuelOmarchy = () => void refreshSystem();
  }
  document.getElementById('btn-theme')!.addEventListener('click', () => togglePopover());
}
