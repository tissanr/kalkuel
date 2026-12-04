import '@fontsource-variable/inter/opsz.css';
import '@fontsource-variable/inter/opsz-italic.css';
import './style.css';
import { Compartment, EditorState } from '@codemirror/state';
import { EditorView, drawSelection, dropCursor, highlightActiveLine, keymap, placeholder } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { syntaxHighlighting } from '@codemirror/language';
import { closeBrackets, closeBracketsKeymap, completionKeymap } from '@codemirror/autocomplete';
import { highlightSelectionMatches, searchKeymap } from '@codemirror/search';
import { calc, recompute } from './calc';
import { livePreview, markdownHighlight } from './livePreview';
import { loadRates } from './rates';
import { inTauri, invoke, isAbort, launchFile, onCloseRequest, onMenuCommand, onOpenRequest, openFile, saveFileAs } from './files';
import { store as docs, type Doc } from './store';
import sample from './sample.md?raw';

const PREVIEW_KEY = 'kalkuel:preview';
const RESULTS_KEY = 'kalkuel:results';
const THEME_KEY = 'kalkuel:theme';
/** Before the workspace, the one document lived in localStorage under these keys. */
const OLD_KEYS = ['kalkuel:doc', 'kalkuel:name', 'kalkuel:dirty'];
/** Autosave this long after the last change. */
const SAVE_DELAY = 500;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const store = {
  get(key: string) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string) {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* storage unavailable */
    }
  },
};

// ---------------------------------------------------------------------------
// Editor

const previewCompartment = new Compartment();
let previewOn = store.get(PREVIEW_KEY) !== 'off';
let resultsOn = store.get(RESULTS_KEY) !== 'off';

/** A fresh editor state per document (its own undo history). */
const makeState = (doc: string) =>
  EditorState.create({
    doc,
    extensions: [
      history(),
      drawSelection(),
      dropCursor(),
      highlightActiveLine(),
      highlightSelectionMatches(),
      closeBrackets(),
      EditorView.lineWrapping,
      markdown({ base: markdownLanguage }),
      syntaxHighlighting(markdownHighlight),
      previewCompartment.of(livePreview(previewOn)),
      calc(),
      placeholder('Start typing … e.g. "rent = 1250 €"'),
      keymap.of([...closeBracketsKeymap, ...defaultKeymap, ...historyKeymap, ...searchKeymap, ...completionKeymap, indentWithTab]),
      EditorView.updateListener.of((u) => u.docChanged && scheduleSave()),
    ],
  });

const view = new EditorView({ parent: $('editor'), state: makeState('') });

// ---------------------------------------------------------------------------
// The document on screen, saved automatically

let current: Doc | null = null;
let pending = false; // edits not written yet
let timer: number | undefined;
let saving: Promise<void> = Promise.resolve(); // writes run one after the other
let failed = false; // the last write failed (reported once, not on every retry)

function scheduleSave() {
  pending = true;
  clearTimeout(timer);
  timer = window.setTimeout(() => void save(), SAVE_DELAY);
}

/** Writes pending edits right away. Resolves once they are written (or the write failed). */
function save(): Promise<void> {
  clearTimeout(timer);
  saving = saving.then(async () => {
    const doc = current;
    if (!pending || !doc) return;
    pending = false;
    try {
      const saved = await docs.write(doc.id, view.state.doc.toString());
      failed = false;
      if (current !== doc) return;
      setCurrent(saved);
      if (saved.id !== doc.id) await docs.saveState({ active: saved.id });
    } catch (e) {
      if (current === doc) pending = true; // written again with the next change or save
      console.error(e);
      if (!failed) alert(`Could not save ${doc.name}: ${e}`);
      failed = true;
    }
  });
  return saving;
}

/** `name.md – Kalkül` (also the native window title). */
function setCurrent(doc: Doc) {
  current = doc;
  $('filename').textContent = doc.name;
  $('filename').title = doc.external ? doc.id : '';
  const title = `${doc.name} – Kalkül`;
  document.title = title;
  if (inTauri) void invoke('set_title', { title });
}

/** Saves the document on screen, then shows `doc`. Stays on the current one if that save fails. */
async function show(doc: Doc, text?: string) {
  text ??= await docs.read(doc.id);
  await save(); // last: also writes what was typed while `doc` was read
  if (pending && current) throw new Error(`${current?.name} could not be saved`);
  setCurrent(doc);
  view.setState(makeState(text));
  await docs.saveState({ active: doc.id });
  view.focus();
}

// ---------------------------------------------------------------------------
// Commands

const report = (what: string) => (e: unknown) => {
  if (!isAbort(e)) alert(`${what}: ${e}`);
};

/** New (+) and Example: a new document in the store; the previous one stays. */
async function newDoc(text = '') {
  await show(await docs.create(text), text);
}

async function openDoc() {
  const f = await openFile();
  if (!f) return;
  if ('doc' in f) await show(f.doc); // desktop: shown and saved at its own place
  else await newDoc(f.text); // browser: the file's text becomes a document in the store
}

/** Save as…: a copy where the user chooses; the document on screen stays where it is. */
async function saveAs() {
  await save();
  await saveFileAs(view.state.doc.toString(), current?.name ?? 'Untitled.md');
}

const newCmd = () => void newDoc().catch(report('Could not create a document'));
const openCmd = () => void openDoc().catch(report('Could not open file'));
const saveAsCmd = () => void saveAs().catch(report('Could not save file'));

function applyResults() {
  document.body.classList.toggle('hide-results', !resultsOn);
  ($('tg-results') as HTMLInputElement).checked = resultsOn;
}

// Theme: auto (follows the system) → light → dark
type Theme = 'auto' | 'light' | 'dark';
const themes: Record<Theme, { icon: string; label: string; next: Theme }> = {
  auto: {
    icon: '<circle cx="8" cy="8" r="5.75"/><path d="M8 2.25v11.5A5.75 5.75 0 0 0 8 2.25z" fill="currentColor"/>',
    label: 'Auto',
    next: 'light',
  },
  light: {
    icon: '<circle cx="8" cy="8" r="2.75"/><path d="M8 1.25v1.5M8 13.25v1.5M1.25 8h1.5M13.25 8h1.5M3.2 3.2l1.06 1.06M11.74 11.74l1.06 1.06M3.2 12.8l1.06-1.06M11.74 4.26l1.06-1.06"/>',
    label: 'Light',
    next: 'dark',
  },
  dark: { icon: '<path d="M13.5 9.6A5.75 5.75 0 1 1 6.4 2.5a4.5 4.5 0 0 0 7.1 7.1z"/>', label: 'Dark', next: 'auto' },
};
const savedTheme = store.get(THEME_KEY);
let theme: Theme = savedTheme === 'light' || savedTheme === 'dark' ? savedTheme : 'auto';

function applyTheme() {
  const root = document.documentElement;
  if (theme === 'auto') delete root.dataset.theme;
  else root.dataset.theme = theme;
  const t = themes[theme];
  const btn = $('btn-theme');
  btn.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true">${t.icon}</svg><span class="label">${t.label}</span>`;
  btn.setAttribute('aria-label', `Theme: ${t.label}`);
  btn.title = `Theme: ${t.label} – click for ${themes[t.next].label}`;
}

function cycleTheme() {
  theme = themes[theme].next;
  store.set(THEME_KEY, theme);
  applyTheme();
}
function setPreview(on: boolean) {
  previewOn = on;
  store.set(PREVIEW_KEY, on ? 'on' : 'off');
  $<HTMLInputElement>('tg-preview').checked = on;
  view.dispatch({ effects: previewCompartment.reconfigure(livePreview(on)) });
}
function setResults(on: boolean) {
  resultsOn = on;
  store.set(RESULTS_KEY, on ? 'on' : 'off');
  applyResults();
}

$('btn-theme').addEventListener('click', cycleTheme);

$('btn-new').addEventListener('click', newCmd);
$('btn-open').addEventListener('click', openCmd);
$('btn-save').addEventListener('click', () => void save());
$<HTMLInputElement>('tg-preview').checked = previewOn;
$<HTMLInputElement>('tg-preview').addEventListener('change', (e) => setPreview((e.target as HTMLInputElement).checked));
$<HTMLInputElement>('tg-results').addEventListener('change', (e) => setResults((e.target as HTMLInputElement).checked));
$('btn-sample').addEventListener('click', () => void newDoc(sample).catch(report('Could not create a document')));

window.addEventListener('keydown', (e) => {
  if (!(e.metaKey || e.ctrlKey)) return;
  const k = e.key.toLowerCase();
  if (k === 's') {
    e.preventDefault();
    if (e.shiftKey) saveAsCmd();
    else void save();
  } else if (k === 'o') {
    e.preventDefault();
    openCmd();
  }
});
// leaving the page, or the window going to the background: write what is pending
window.addEventListener('pagehide', () => void save());
document.addEventListener('visibilitychange', () => document.hidden && void save());

applyResults();
applyTheme();
// Desktop on macOS: the traffic lights sit inside the toolbar (see style.css)
if (inTauri && /Mac/.test(navigator.platform)) {
  document.documentElement.classList.add('desktop-mac');
  document.querySelectorAll('.bar, .brand, .file, .actions').forEach((el) => el.setAttribute('data-tauri-drag-region', ''));
}
onMenuCommand((id) => {
  if (id === 'new') newCmd();
  else if (id === 'open') openCmd();
  else if (id === 'save') void save();
  else if (id === 'save_as') saveAsCmd();
  else if (id === 'preview') setPreview(!previewOn);
  else if (id === 'results') setResults(!resultsOn);
  else if (id === 'theme') cycleTheme();
});
onOpenRequest((doc) => void show(doc).catch(report('Could not open file')));
onCloseRequest(() => void save().finally(() => invoke('exit_app')));

// ---------------------------------------------------------------------------
// Start

/**
 * Before the workspace, the document lived in localStorage. If it holds real text (not empty, not
 * the unchanged example), it becomes a document in the store. The old keys are removed only after that.
 */
async function migrate(): Promise<Doc | null> {
  const old = store.get('kalkuel:doc');
  const doc = old !== null && old.trim() !== '' && old !== sample ? await docs.create(old) : null;
  try {
    for (const k of OLD_KEYS) localStorage.removeItem(k);
  } catch {
    /* storage unavailable */
  }
  return doc;
}

/** The document to show at start: a launched file, a migrated one, the last one shown, the newest, or the example. */
async function start() {
  const migrated = await migrate();
  const first = (await launchFile()) ?? migrated;
  if (first) return show(first);
  const { active } = await docs.state();
  const list = await docs.list();
  const last = list.find((d) => d.id === active) ?? list[0];
  return last ? show(last) : newDoc(sample);
}

const toTop = () => (view.scrollDOM.scrollTop = 0);
start()
  .catch(report('Could not load documents'))
  .finally(() => {
    // Start at the top (the desktop webview may restore a scroll position or scroll on focus)
    toTop();
    requestAnimationFrame(toTop);
    window.addEventListener('load', toTop, { once: true });
    document.body.dataset.ready = '';
  });

// Exchange rates
loadRates().then((s) => {
  view.dispatch({ effects: recompute.of(null) });
  document.querySelector('.rates')?.classList.add(s.source === 'fallback' ? 'offline' : 'live');
  $('status-rates').textContent =
    s.source === 'fallback' ? 'Exchange rates: approximate (offline)' : `Exchange rates: ECB, as of ${s.date}`;
});
