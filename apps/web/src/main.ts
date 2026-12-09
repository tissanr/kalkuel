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
import { store as docs, type Doc, type WorkspaceState } from './store';
import { current as appearance, initAppearance, nextTheme, update as updateAppearance, setMode, togglePopover, zoom } from './appearance';
import { run, setHandlers, shortcutLabel } from './commands';
import { showFolder, toggleSettings } from './settings';
import { initPalette, togglePalette } from './palette';
import { initToolbar, showToolbar } from './toolbar';
import { minimap } from './minimap';
import sample from './sample.md?raw';

const PREVIEW_KEY = 'kalkuel:preview';
const RESULTS_KEY = 'kalkuel:results';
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
      minimap(),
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
      const saved = await docs.write(doc.id, view.state.doc.toString(), inTauri ? doc.modified : undefined);
      failed = false;
      if (current !== doc) return;
      setCurrent(saved);
      if (saved.id !== doc.id) {
        remember(doc.id, saved.id);
        await saveWorkspace();
      }
      if (saved.conflict) notice(`${doc.name} was changed by another program. Your text is saved as ${saved.name}.`);
    } catch (e) {
      if (current === doc) pending = true; // written again with the next change or save
      console.error(e);
      if (!failed) alert(`Could not save ${doc.name}: ${e}`);
      failed = true;
    }
  });
  return saving;
}

/** One open document with its own editor state (undo history, cursor) and scroll position. */
type Tab = { doc: Doc; state: EditorState; scroll: number };
let tabs: Tab[] = [];
let activeTab: Tab | null = null;
let closedIds: string[] = []; // most recently closed last
let workspace: WorkspaceState = {};

/** `name.md – Kalkül` (also the native window title). */
function setCurrent(doc: Doc) {
  current = doc;
  if (activeTab) activeTab.doc = doc;
  $('filename').textContent = doc.name;
  $('filename').title = doc.external ? doc.id : '';
  const title = `${doc.name} – Kalkül`;
  document.title = title;
  if (inTauri) void invoke('set_title', { title });
  renderTabs();
}

let recentIds: string[] = []; // most recently shown first, at most RECENT
const RECENT = 10;

const saveWorkspace = () =>
  docs.saveState({
    ...workspace,
    active: current?.id,
    tabs: tabs.map((t) => t.doc.id),
    closed: closedIds.slice(-20),
    recent: recentIds,
  });

/** A document got another id (renamed): the lists that hold ids follow. */
function remember(oldId: string, newId: string) {
  const swap = (l: string[]) => l.map((id) => (id === oldId ? newId : id));
  closedIds = swap(closedIds);
  recentIds = swap(recentIds);
}

// A short message under the tab bar
let noticeTimer: number | undefined;
function notice(text: string) {
  const el = $('notice');
  el.textContent = text;
  el.hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = window.setTimeout(() => (el.hidden = true), 8000);
}

/** A menu item; `'-'` is a separator. `shortcut` is shown on the right (`Mod+S`). */
type MenuItem = { label: string; run: () => void; shortcut?: string } | '-';

// Pop-up menu at a position (Open Recent, tab context menu, ☰ menu); closes on any click or Escape
function popup(x: number, y: number, items: MenuItem[], empty = '') {
  document.querySelector('.menu')?.remove();
  const menu = document.createElement('div');
  menu.className = 'menu';
  menu.setAttribute('role', 'menu');
  if (!items.length) menu.insertAdjacentHTML('beforeend', `<div class="empty">${empty}</div>`);
  for (const it of items) {
    if (it === '-') {
      menu.append(Object.assign(document.createElement('hr'), { role: 'separator' }));
      continue;
    }
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('role', 'menuitem');
    b.textContent = it.label;
    if (it.shortcut) b.append(Object.assign(document.createElement('kbd'), { textContent: shortcutLabel(it.shortcut) }));
    b.addEventListener('click', it.run);
    menu.append(b);
  }
  menu.style.top = `${y}px`;
  document.body.append(menu);
  // keep it inside the window (the ☰ menu opens at the right edge)
  menu.style.left = `${Math.max(8, Math.min(x, window.innerWidth - 8 - menu.offsetWidth))}px`;
  const close = () => {
    menu.remove();
    document.removeEventListener('click', close, true);
    document.removeEventListener('keydown', onKey, true);
  };
  const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
  // listen after the click that opened the menu
  setTimeout(() => document.addEventListener('click', close, true));
  document.addEventListener('keydown', onKey, true);
}

/** Shows `tab` in the editor (the one on screen has been saved and stashed by the caller). */
async function activate(tab: Tab) {
  activeTab = tab;
  setCurrent(tab.doc);
  view.setState(tab.state);
  // the stashed state may predate the Live Preview switch and fresh exchange rates
  view.dispatch({ effects: [previewCompartment.reconfigure(livePreview(previewOn)), recompute.of(null)] });
  view.scrollDOM.scrollTop = tab.scroll;
  await saveWorkspace();
  view.focus();
}

/** Writes what is pending and keeps the editor state of the tab on screen. Throws if the save failed. */
async function leave() {
  await save();
  if (pending && current) throw new Error(`${current.name} could not be saved`);
  if (activeTab) {
    activeTab.state = view.state;
    activeTab.scroll = view.scrollDOM.scrollTop;
  }
}

/** Shows `doc` in its tab, opening one if needed. Stays on the current one if that save fails. */
async function show(doc: Doc, text?: string) {
  let tab = tabs.find((t) => t.doc.id === doc.id);
  if (!tab) tab = { doc, state: makeState(text ?? (await docs.read(doc.id))), scroll: 0 };
  if (tab === activeTab) return;
  await leave();
  if (!tabs.includes(tab)) tabs.push(tab);
  closedIds = closedIds.filter((id) => id !== doc.id);
  recentIds = [doc.id, ...recentIds.filter((id) => id !== doc.id)].slice(0, RECENT);
  await activate(tab);
  void syncRecentMenu();
}

/** The recent documents that still exist, most recent first. */
async function recentDocs(): Promise<Doc[]> {
  const found = await Promise.all(
    recentIds.map((id) => tabs.find((t) => t.doc.id === id)?.doc ?? docs.reopen(id).catch(() => null)),
  );
  return found.filter((d): d is Doc => Boolean(d));
}

let recentMenu: Doc[] = []; // what File → Open Recent shows (menu items are numbered)
/** Desktop on macOS: File → Open Recent follows the list. */
async function syncRecentMenu() {
  if (!inTauri || appMenu) return;
  recentMenu = await recentDocs();
  await invoke('set_recent_menu', { names: recentMenu.map((d) => d.name.replace(/\.md$/i, '')) }).catch(console.error);
}

/** Closes `tab`. `trash`: the document goes to the trash (browser: is deleted) instead of just closing. */
async function closeTab(tab: Tab, trash = false) {
  if (trash) {
    if (!inTauri && !confirm(`Delete “${tab.doc.name}”? This cannot be undone.`)) return;
    if (tab === activeTab) {
      clearTimeout(timer); // nothing may be written to the file any more
      pending = false;
      await saving;
    }
    await docs.trash(tab.doc.id);
    recentIds = recentIds.filter((id) => id !== tab.doc.id);
    closedIds = closedIds.filter((id) => id !== tab.doc.id);
    void syncRecentMenu();
  } else if (tab === activeTab) await leave();
  const i = tabs.indexOf(tab);
  if (i < 0) return;
  const text = tab.state.doc.toString();
  tabs.splice(i, 1);
  if (trash) {
    // already gone
  } else if (text === '' && !tab.doc.external) await docs.discard(tab.doc.id).catch(console.error); // never written to: nothing to keep
  else closedIds.push(tab.doc.id);
  if (tab !== activeTab) {
    renderTabs();
    await saveWorkspace();
  } else if (tabs.length) {
    await activate(tabs[Math.min(i, tabs.length - 1)]);
  } else {
    activeTab = null;
    await newDoc();
  }
}

/** ⌘⇧T: the last closed tab that still exists. */
async function reopenTab() {
  const list = await docs.list();
  while (closedIds.length) {
    const id = closedIds.pop()!;
    const doc = list.find((d) => d.id === id) ?? (await docs.reopen(id));
    if (doc) return show(doc);
  }
}

/** Renames the document of `tab` by hand (the name is kept from then on). */
async function renameTab(tab: Tab, name: string) {
  if (!name.trim() || name.trim() === tab.doc.name.replace(/\.md$/i, '')) return;
  if (tab === activeTab) await leave();
  const old = tab.doc.id;
  tab.doc = await docs.rename(old, name);
  remember(old, tab.doc.id);
  if (tab === activeTab) setCurrent(tab.doc);
  else renderTabs();
  await saveWorkspace();
  void syncRecentMenu();
}

/** Double-click on a tab name: edit it in place. Enter renames, Escape cancels. */
let renaming = false;
function startRename(tab: Tab, label: HTMLElement) {
  const input = document.createElement('input');
  input.className = 'tab-rename';
  input.value = tab.doc.name.replace(/\.md$/i, '');
  input.setAttribute('aria-label', 'Rename');
  renaming = true;
  let done = false;
  const finish = (apply: boolean) => {
    if (done) return;
    done = true;
    renaming = false;
    const name = input.value;
    renderTabs();
    if (apply) queue('Could not rename', () => renameTab(tab, name));
    else view.focus();
  };
  input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') finish(true);
    else if (e.key === 'Escape') finish(false);
  });
  input.addEventListener('blur', () => finish(true));
  input.addEventListener('click', (e) => e.stopPropagation());
  input.addEventListener('dblclick', (e) => e.stopPropagation());
  label.replaceWith(input);
  input.focus();
  input.select();
}

/** The document on screen changed on disk (desktop): reload it unless it has edits of its own. */
async function checkDisk() {
  const tab = activeTab;
  if (!inTauri || !tab || pending || renaming) return;
  const now = await docs.stat(tab.doc.id);
  if (!now || now.modified === tab.doc.modified || tab !== activeTab || pending) return;
  const text = await docs.read(now.id);
  if (tab !== activeTab || pending) return;
  tab.doc = now;
  view.setState(makeState(text));
  view.dispatch({ effects: recompute.of(null) });
  setCurrent(now);
}

async function switchBy(step: number) {
  if (tabs.length < 2 || !activeTab) return;
  await show(tabs[(tabs.indexOf(activeTab) + step + tabs.length) % tabs.length].doc);
}

// Tab actions run one after the other, so quick clicks cannot interleave
let busy: Promise<unknown> = Promise.resolve();
const queue = (what: string, fn: () => Promise<unknown>) => {
  busy = busy.then(fn).catch(report(what));
};

function renderTabs() {
  if (renaming) return; // the input is being typed in; it renders again when done
  const bar = $('tabs');
  bar.replaceChildren(
    ...tabs.map((tab) => {
      const el = document.createElement('div');
      el.className = 'tab' + (tab === activeTab ? ' active' : '');
      el.setAttribute('role', 'tab');
      el.setAttribute('aria-selected', String(tab === activeTab));
      if (tab.doc.external) {
        el.title = tab.doc.id;
        el.insertAdjacentHTML(
          'beforeend',
          '<svg class="tab-ext" viewBox="0 0 16 16" aria-hidden="true"><path d="M6.5 9.5l3-3M7 4.5l1-1a2.5 2.5 0 0 1 3.5 3.5l-1 1M9 11.5l-1 1A2.5 2.5 0 0 1 4.5 9l1-1"/></svg>',
        );
      }
      const name = document.createElement('span');
      name.className = 'tab-name';
      name.textContent = tab.doc.name.replace(/\.md$/i, '');
      const x = document.createElement('button');
      x.type = 'button';
      x.className = 'tab-close';
      x.title = 'Close tab';
      x.setAttribute('aria-label', 'Close tab');
      x.textContent = '×';
      x.addEventListener('click', (e) => {
        e.stopPropagation();
        queue('Could not close the tab', () => closeTab(tab));
      });
      el.append(name, x);
      el.addEventListener('mousedown', (e) => e.button === 1 && e.preventDefault());
      el.addEventListener('auxclick', (e) => e.button === 1 && queue('Could not close the tab', () => closeTab(tab)));
      el.addEventListener('click', () => queue('Could not switch tabs', () => show(tab.doc)));
      el.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        popup(e.clientX, e.clientY, [
          { label: 'Rename', run: () => startRename(tab, el.querySelector('.tab-name') as HTMLElement) },
          { label: 'Move to Trash', run: () => queue('Could not move to the trash', () => closeTab(tab, true)) },
          { label: 'Close Tab', run: () => queue('Could not close the tab', () => closeTab(tab)) },
        ]);
      });
      return el;
    }),
  );
  bar.querySelector('.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

// The bar itself stays when the tabs are drawn again, so a double-click is caught here
$('tabs').addEventListener('dblclick', (e) => {
  const el = (e.target as Element).closest('.tab-name');
  const i = el ? [...$('tabs').children].indexOf(el.closest('.tab')!) : -1;
  if (el && tabs[i]) startRename(tabs[i], el as HTMLElement);
});

// ---------------------------------------------------------------------------
// Commands

const report = (what: string) => (e: unknown) => {
  if (!isAbort(e)) alert(`${what}: ${e}`);
};

/** New (+) and Example: a new document in a new tab; the previous one stays. */
async function newDoc(text = '') {
  await show(await docs.create(text), text);
}

async function openDoc() {
  const f = await openFile();
  if (!f) return;
  if ('doc' in f) await show(f.doc); // desktop: shown and saved at its own place
  else if (f.handle && docs.attach) await show(await docs.attach(f.name, f.text, f.handle), f.text); // browser with file handles: saved in place
  else {
    // browser without file handles: the file's text becomes a document in the store
    await newDoc(f.text);
    notice(`${f.name} was imported as a new document. This browser cannot save to the original file.`);
  }
}

/** Open Recent: the last documents, from the folder and from elsewhere; missing files are skipped. */
async function showRecent(button: HTMLElement) {
  const list = await recentDocs();
  const r = button.getBoundingClientRect();
  popup(
    r.left,
    r.bottom + 4,
    list.map((d) => ({ label: d.name.replace(/\.md$/i, ''), run: () => queue('Could not open file', () => show(d)) })),
    'No recent documents',
  );
}

/** Desktop: save what is pending, then end the app (closing the window, ⌘Q/Ctrl+Q, ☰ → Quit). */
const quit = () => void save().finally(() => invoke('exit_app'));

/** Desktop on Linux (and Windows): the ☰ menu in the toolbar instead of a native menu bar. */
const appMenu = inTauri && !/Mac/.test(navigator.platform);

/**
 * Desktop on Linux (and Windows): no native menu bar; the ☰ button at the right end of the toolbar
 * opens this menu instead. Edit (undo, copy, paste …) works with the usual keys.
 */
function showAppMenu(button: HTMLElement) {
  const r = button.getBoundingClientRect();
  const item = (id: string, label: string, shortcut?: string): MenuItem => ({ label, shortcut, run: () => run(id) });
  popup(r.right, r.bottom + 4, [
    item('new', 'New Tab', 'Mod+T'),
    item('open', 'Open…', 'Mod+O'),
    { label: 'Open Recent…', run: () => void showRecent(button).catch(report('Could not list recent documents')) },
    item('save', 'Save', 'Mod+S'),
    item('save_as', 'Save as…', 'Mod+Shift+S'),
    item('reopen_tab', 'Reopen Closed Tab', 'Mod+Shift+T'),
    '-',
    item('choose_folder', 'Choose Documents Folder…'),
    '-',
    item('palette', 'Command Palette…', 'Mod+K'),
    item('appearance', 'Appearance…'),
    item('settings', 'Settings…', 'Mod+,'),
    '-',
    { label: 'Quit', shortcut: 'Mod+Q', run: quit },
  ]);
}

/** What the desktop's `docs_move_to` did: `[old id, new id]` pairs, files left in the old folder and why. */
type Moved = { folder: string; moved: [string, string][]; left: string[]; error: string | null };

/** Tell what changing the folder did: under the tab bar and in the settings page. */
function folderNotice(text: string) {
  notice(text);
  void showFolder(text).catch(console.error);
}

/**
 * Change… (settings page) and File → Choose Documents Folder…: pick a folder, then (native dialog)
 * move the documents there, leave them where they are, or cancel. Edits are saved first; the
 * moving runs in the save queue, so no write reaches a file while it moves.
 */
async function chooseFolder() {
  if (!inTauri) return; // the browser keeps documents in its own storage
  const to =(await invoke('pick_folder')) as string | null;
  if (!to) return;
  let answer: string;
  try {
    answer = (await invoke('ask_move', { to })) as string;
  } catch (e) {
    return folderNotice(`This folder can't be used. ${e}`);
  }
  if (answer !== 'move' && answer !== 'leave') return;
  await save();
  if (pending && current) throw new Error(`${current.name} could not be saved`);
  let text = '';
  const change = saving.then(async () => {
    let pairs: [string, string][] = [];
    if (answer === 'leave') {
      const folder = (await invoke('docs_set_folder', { to })) as string;
      text = `New documents are saved in ${folder}. The documents stay where they were.`;
    } else {
      const r = (await invoke('docs_move_to', { to })) as Moved;
      pairs = r.moved;
      const n = (k: number) => `${k} document${k === 1 ? '' : 's'}`;
      text = `Moved ${n(r.moved.length)} to ${r.folder}.`;
      if (r.error) text += ` Not moved (they stay in the old folder and keep working from there): ${r.left.join(', ')}. ${r.error}`;
    }
    // the open tabs, recently closed and recent documents follow; documents left behind are now from elsewhere
    const map = new Map(pairs);
    const swap = (id: string) => map.get(id) ?? id;
    for (const t of tabs) t.doc = (await docs.stat(swap(t.doc.id))) ?? { ...t.doc, id: swap(t.doc.id) };
    closedIds = closedIds.map(swap);
    recentIds = recentIds.map(swap);
    if (activeTab) setCurrent(activeTab.doc);
    await saveWorkspace();
  });
  saving = change.catch(() => {});
  await change;
  void syncRecentMenu();
  folderNotice(text);
}

/** Save as…: a copy where the user chooses; the document on screen stays where it is. */
async function saveAs() {
  await save();
  await saveFileAs(view.state.doc.toString(), current?.name ?? 'Untitled.md');
}

const newCmd = () => queue('Could not create a document', () => newDoc());
const openCmd = () => queue('Could not open file', openDoc);
const closeCmd = () => activeTab && queue('Could not close the tab', () => closeTab(activeTab!));
const reopenCmd = () => queue('Could not reopen the tab', reopenTab);
const saveAsCmd = () => void saveAs().catch(report('Could not save file'));

function applyResults() {
  document.body.classList.toggle('hide-results', !resultsOn);
  ($('tg-results') as HTMLInputElement).checked = resultsOn;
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

// What each command does. The toolbar, the native menu and the keyboard all call `run(id)`.
setHandlers({
  new: { run: newCmd },
  close_tab: { run: closeCmd },
  reopen_tab: { run: reopenCmd },
  next_tab: { run: () => queue('Could not switch tabs', () => switchBy(1)) },
  prev_tab: { run: () => queue('Could not switch tabs', () => switchBy(-1)) },
  open: { run: openCmd },
  save: { run: () => void save() },
  save_as: { run: saveAsCmd },
  choose_folder: { run: () => queue('Could not change the documents folder', chooseFolder) },
  sample: { run: () => queue('Could not create a document', () => newDoc(sample)) },
  preview: { run: () => setPreview(!previewOn), checked: () => previewOn },
  results: { run: () => setResults(!resultsOn), checked: () => resultsOn },
  minimap: { run: () => updateAppearance({ minimap: !appearance().minimap }), checked: () => appearance().minimap },
  toolbar_always: { run: () => updateAppearance({ toolbar: 'always' }), checked: () => appearance().toolbar === 'always' },
  toolbar_reveal: { run: () => updateAppearance({ toolbar: 'reveal' }), checked: () => appearance().toolbar === 'reveal' },
  toolbar_off: { run: () => updateAppearance({ toolbar: 'off' }), checked: () => appearance().toolbar === 'off' },
  show_toolbar: { run: showToolbar },
  appearance: { run: () => togglePopover(true) },
  settings: { run: () => toggleSettings() },
  palette: { run: () => togglePalette() },
  mode_auto: { run: () => setMode('auto') },
  mode_light: { run: () => setMode('light') },
  mode_dark: { run: () => setMode('dark') },
  next_theme: { run: nextTheme },
  zoom_in: { run: () => zoom(1) },
  zoom_out: { run: () => zoom(-1) },
  zoom_reset: { run: () => zoom(0) },
});

$('btn-new').addEventListener('click', () => run('new'));
$('btn-open').addEventListener('click', () => run('open'));
$('btn-recent').addEventListener('click', (e) => void showRecent(e.currentTarget as HTMLElement).catch(report('Could not list recent documents')));
$('btn-save').addEventListener('click', () => run('save'));
$<HTMLInputElement>('tg-preview').checked = previewOn;
$<HTMLInputElement>('tg-preview').addEventListener('change', () => run('preview'));
$<HTMLInputElement>('tg-results').addEventListener('change', () => run('results'));
$<HTMLInputElement>('tg-minimap').addEventListener('change', () => run('minimap'));
$('btn-sample').addEventListener('click', () => run('sample'));
$('tab-new').addEventListener('click', () => run('new'));

initPalette({
  tabs: () => tabs.map((t) => ({ name: t.doc.name, go: () => queue('Could not switch tabs', () => show(t.doc)) })),
  focusEditor: () => view.focus(),
});

window.addEventListener('keydown', (e) => {
  if (!(e.metaKey || e.ctrlKey)) return;
  const k = e.key.toLowerCase();
  const go = (id: string) => {
    e.preventDefault();
    run(id);
  };
  if (k === '+' || k === '=') go('zoom_in');
  else if (k === '-' || k === '_') go('zoom_out');
  else if (k === '0') go('zoom_reset');
  else if (k === ',') go('settings');
  else if (k === 'k' && !e.shiftKey) go('palette');
  else if (k === 'b' && e.shiftKey) go('show_toolbar');
  else if (k === 's') go(e.shiftKey ? 'save_as' : 'save');
  else if (k === 'o') go('open');
  else if (k === 't') go(e.shiftKey ? 'reopen_tab' : 'new');
  else if (k === 'w') go('close_tab');
  else if (k === 'q' && appMenu) {
    // on macOS the native menu's ⌘Q does this
    e.preventDefault();
    quit();
  }
  else if (e.key === 'Tab' && e.ctrlKey) go(e.shiftKey ? 'prev_tab' : 'next_tab');
  else if (/^[1-9]$/.test(k) && !e.shiftKey && !e.altKey) {
    const n = Number(k);
    e.preventDefault();
    queue('Could not switch tabs', async () => tabs[n - 1] && show(tabs[n - 1].doc));
  }
});
// leaving the page, or the window going to the background: write what is pending
window.addEventListener('pagehide', () => void save());
document.addEventListener('visibilitychange', () => document.hidden && void save());
// coming back to the window: has the file changed on disk meanwhile?
window.addEventListener('focus', () => queue('Could not reload the file', checkDisk));

applyResults();
initAppearance();
initToolbar();
// Desktop on macOS: the traffic lights sit inside the toolbar (see style.css)
if (inTauri && /Mac/.test(navigator.platform)) {
  document.documentElement.classList.add('desktop-mac');
  document.querySelectorAll('.bar, .brand, .file, .actions, .tabbar').forEach((el) => el.setAttribute('data-tauri-drag-region', ''));
}
// Desktop elsewhere: the ☰ menu instead of a native menu bar
if (appMenu) {
  document.documentElement.classList.add('desktop-menu');
  // in the toolbar, and in the tab bar while the toolbar is off
  for (const id of ['btn-menu', 'tab-menu']) $(id).addEventListener('click', (e) => showAppMenu(e.currentTarget as HTMLElement));
}
onMenuCommand((id) => {
  if (id.startsWith('recent:')) {
    const doc = recentMenu[Number(id.slice(7))];
    if (doc) queue('Could not open file', () => show(doc));
  } else run(id);
});
onOpenRequest((doc) => queue('Could not open file', () => show(doc)));
onCloseRequest(quit);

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
  workspace = await docs.state();
  closedIds = workspace.closed ?? [];
  recentIds = workspace.recent ?? [];
  const list = await docs.list();
  for (const id of workspace.tabs ?? [workspace.active ?? list[0]?.id]) {
    if (tabs.some((t) => t.doc.id === id)) continue;
    const doc = list.find((d) => d.id === id) ?? (id ? await docs.reopen(id) : null); // also files from elsewhere
    if (!doc) continue;
    const text = await docs.read(id).catch(() => null);
    if (text !== null) tabs.push({ doc, state: makeState(text), scroll: 0 });
  }
  if (first) return show(first);
  const tab = tabs.find((t) => t.doc.id === workspace.active) ?? tabs[tabs.length - 1];
  return tab ? activate(tab) : newDoc(sample);
}

const toTop = () => (view.scrollDOM.scrollTop = 0);
start()
  .catch(report('Could not load documents'))
  .finally(() => {
    // Start at the top (the desktop webview may restore a scroll position or scroll on focus)
    toTop();
    void syncRecentMenu();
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
