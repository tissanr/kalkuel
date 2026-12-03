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
import { attachPath, forgetFile, hasFile, inTauri, invoke, isAbort, onCloseRequest, onMenuCommand, onOpenRequest, openFile, saveFile, saveFileAs } from './files';
import { askUnsaved } from './unsaved';
import sample from './sample.md?raw';

const DOC_KEY = 'kalkuel:doc';
const NAME_KEY = 'kalkuel:name';
const PREVIEW_KEY = 'kalkuel:preview';
const RESULTS_KEY = 'kalkuel:results';
const THEME_KEY = 'kalkuel:theme';
const DIRTY_KEY = 'kalkuel:dirty';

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
// File state

let fileName = store.get(NAME_KEY) ?? 'Untitled.md';
let dirty = store.get(DIRTY_KEY) === '1'; // kept across restarts: text never saved to a file stays "unsaved"

function setFileName(name: string) {
  fileName = name;
  store.set(NAME_KEY, name);
  $('filename').textContent = name;
  updateTitle();
}
/** `name.md – Kalkül`, with `•` in front while there are unsaved changes (also the native window title). */
function updateTitle() {
  const title = `${dirty ? '• ' : ''}${fileName} – Kalkül`;
  document.title = title;
  if (inTauri) void invoke('set_title', { title });
}
function setDirty(d: boolean) {
  dirty = d;
  store.set(DIRTY_KEY, d ? '1' : '0');
  $('dirty').hidden = !d;
  updateTitle();
}
/** Unsaved changes worth asking about: an empty document or the unchanged example is not. */
function hasUnsaved() {
  const text = view.state.doc.toString();
  return dirty && text !== '' && text !== sample;
}

// ---------------------------------------------------------------------------
// Editor

const previewCompartment = new Compartment();
let previewOn = store.get(PREVIEW_KEY) !== 'off';
let resultsOn = store.get(RESULTS_KEY) !== 'off';
let saveTimer: number | undefined;

const view = new EditorView({
  parent: $('editor'),
  state: EditorState.create({
    doc: store.get(DOC_KEY) ?? sample,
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
      EditorView.updateListener.of((u) => {
        if (!u.docChanged) return;
        setDirty(true);
        clearTimeout(saveTimer);
        saveTimer = window.setTimeout(() => store.set(DOC_KEY, u.state.doc.toString()), 300);
      }),
    ],
  }),
});

function setDoc(text: string, name: string) {
  view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text }, selection: { anchor: 0 } });
  store.set(DOC_KEY, text);
  setFileName(name);
  setDirty(false);
  view.focus();
}

// ---------------------------------------------------------------------------
// Commands

/** Before the text is replaced or the window closes: true if that may go ahead. */
async function mayReplace() {
  if (!hasUnsaved()) return true;
  const choice = await askUnsaved(fileName);
  if (choice === 'save') return saveDoc();
  return choice === 'discard';
}

async function newDoc() {
  if (!(await mayReplace())) return;
  forgetFile();
  setDoc('', 'Untitled.md');
}

async function openDoc() {
  if (!(await mayReplace())) return;
  try {
    const f = await openFile();
    if (f) setDoc(f.text, f.name);
  } catch (e) {
    if (!isAbort(e)) alert(`Could not open file: ${e}`);
  }
}

/** Returns true if the text was written. */
async function saveDoc(saveAs = false) {
  const text = view.state.doc.toString();
  try {
    setFileName(await (saveAs ? saveFileAs : saveFile)(text, fileName));
    setDirty(false);
    return true;
  } catch (e) {
    if (!isAbort(e)) alert(`Could not save file: ${e}`);
    return false;
  }
}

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

$('btn-new').addEventListener('click', () => void newDoc());
$('btn-open').addEventListener('click', () => void openDoc());
$('btn-save').addEventListener('click', () => void saveDoc());
$<HTMLInputElement>('tg-preview').checked = previewOn;
$<HTMLInputElement>('tg-preview').addEventListener('change', (e) => setPreview((e.target as HTMLInputElement).checked));
$<HTMLInputElement>('tg-results').addEventListener('change', (e) => setResults((e.target as HTMLInputElement).checked));
$('btn-sample').addEventListener('click', async () => {
  if (!(await mayReplace())) return;
  forgetFile();
  setDoc(sample, 'Example.md');
});

window.addEventListener('keydown', (e) => {
  if (!(e.metaKey || e.ctrlKey)) return;
  const k = e.key.toLowerCase();
  if (k === 's') {
    e.preventDefault();
    void saveDoc(e.shiftKey);
  } else if (k === 'o') {
    e.preventDefault();
    void openDoc();
  }
});
window.addEventListener('beforeunload', (e) => {
  if (dirty && hasFile()) e.preventDefault();
});

setFileName(fileName);
$('dirty').hidden = !dirty;
applyResults();
applyTheme();
// Desktop on macOS: the traffic lights sit inside the toolbar (see style.css)
if (inTauri && /Mac/.test(navigator.platform)) {
  document.documentElement.classList.add('desktop-mac');
  document.querySelectorAll('.bar, .brand, .file, .actions').forEach((el) => el.setAttribute('data-tauri-drag-region', ''));
}
view.focus();
// Start at the top (the desktop webview may restore a scroll position or scroll on focus)
const toTop = () => (view.scrollDOM.scrollTop = 0);
toTop();
requestAnimationFrame(toTop);
window.addEventListener('load', toTop, { once: true });
onMenuCommand((id) => {
  if (id === 'new') void newDoc();
  else if (id === 'open') void openDoc();
  else if (id === 'save') void saveDoc();
  else if (id === 'save_as') void saveDoc(true);
  else if (id === 'preview') setPreview(!previewOn);
  else if (id === 'results') setResults(!resultsOn);
  else if (id === 'theme') cycleTheme();
});
onOpenRequest(async (f) => {
  if (!(await mayReplace())) return;
  if (f.path) attachPath(f.path);
  setDoc(f.text, f.name);
});
onCloseRequest(async () => {
  if (await mayReplace()) void invoke('exit_app');
});

// Exchange rates
loadRates().then((s) => {
  view.dispatch({ effects: recompute.of(null) });
  document.querySelector('.rates')?.classList.add(s.source === 'fallback' ? 'offline' : 'live');
  $('status-rates').textContent =
    s.source === 'fallback' ? 'Exchange rates: approximate (offline)' : `Exchange rates: ECB, as of ${s.date}`;
});
