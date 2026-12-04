// Where documents live. Desktop: `.md` files in the documents folder (Rust commands, see
// apps/desktop/src-tauri/src/docs.rs). Browser: IndexedDB. main.ts uses only this interface.
import { inTauri, invoke } from './files';

/** A document. Desktop ids are paths, browser ids are generated. `name` is the file name (`Einkauf.md`). */
export type Doc = { id: string; name: string; external: boolean; modified: number };

/** A write's result; `conflict`: the file was changed elsewhere, this is the new file with Kalkül's text. */
export type Written = Doc & { conflict?: boolean };

/** A file handle of the browser (File System Access API). */
export type FileHandle = {
  name: string;
  getFile(): Promise<File>;
  createWritable(): Promise<{ write(d: string): Promise<void>; close(): Promise<void> }>;
  queryPermission?(o: { mode: 'readwrite' }): Promise<string>;
};

/** What is open (kept across restarts). */
export type WorkspaceState = { active?: string; tabs?: string[]; closed?: string[]; recent?: string[] };

export interface Store {
  /** Documents in the store (not files from elsewhere), most recently changed first. */
  list(): Promise<Doc[]>;
  /** A new document, named after `text`. */
  create(text?: string): Promise<Doc>;
  read(id: string): Promise<string>;
  /**
   * Saves `text`; a document in the store is renamed after its heading unless named by hand. Returns it (the id may change).
   * `base` is the modification time the caller last saw (desktop): if the file has another one, someone else changed it,
   * the text goes to `<name> (Kalkül).md` instead and the result says `conflict`.
   */
  write(id: string, text: string, base?: number): Promise<Written>;
  /** Renames by hand; the name is kept from then on. */
  rename(id: string, name: string): Promise<Doc>;
  /** Desktop: to the system trash (also files from elsewhere). Browser: deleted. */
  trash(id: string): Promise<void>;
  /** Deletes an empty document of the store for good (its tab was closed unused). */
  discard(id: string): Promise<void>;
  /** The document as it is now (null if it is gone or not allowed). */
  stat(id: string): Promise<Doc | null>;
  /** A known document again, also one from elsewhere (recent files, saved tabs). Null if missing. */
  reopen(id: string): Promise<Doc | null>;
  /** Browser only: a file the user picked, kept with its file handle so that it is saved in place. */
  attach?(name: string, text: string, handle: FileHandle): Promise<Doc>;
  state(): Promise<WorkspaceState>;
  saveState(state: WorkspaceState): Promise<void>;
}

// ---------------------------------------------------------------------------
// Names (the desktop does the same in Rust: `derive_name`, `clean_name`)

const FORBIDDEN = /[/\\:*?"<>|]/g;

/** A line or a name typed by hand turned into a safe file name without extension. */
export function cleanName(line: string): string {
  let s = line.trim().replace(/^#+\s*/, '');
  for (let before = ''; before !== s; ) {
    before = s;
    s = s
      .replace(/^>+\s*/, '')
      .replace(/^[-*+] /, '')
      .replace(/^\[[ xX]\] /, '')
      .replace(/^\d+\. /, '');
  }
  s = s
    .replace(/\]\([^)]*\)?/g, '')
    .replace(/[*_`~[\]]/g, '')
    .replace(FORBIDDEN, '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .split(/\s+/)
    .filter(Boolean)
    .join(' ')
    .replace(/^\.+/, '');
  s = [...s].slice(0, 60).join('').trim();
  return s || 'Untitled';
}

/** The file name (without `.md`) for a document: first heading, else first non-empty line. */
export function deriveName(text: string): string {
  let lines = text.split(/\r?\n/);
  if (lines[0]?.trim() === '---') {
    const end = lines.findIndex((l, i) => i > 0 && l.trim() === '---');
    if (end > 0) lines = lines.slice(end + 1);
  }
  let first: string | undefined;
  let heading: string | undefined;
  let fenced = false;
  for (const line of lines) {
    const t = line.trim();
    if (t.startsWith('```') || t.startsWith('~~~')) {
      fenced = !fenced;
      continue;
    }
    if (!t) continue;
    first ??= t;
    if (!fenced && /^#{1,6}( |$)/.test(t)) {
      heading = t.replace(/ #+$/, '');
      break;
    }
  }
  return cleanName(heading ?? first ?? '');
}

/** `name.md`, or `name 2.md` … if taken. `current` does not count as taken. */
function uniqueName(name: string, taken: Doc[], current?: string): string {
  const names = new Set(taken.map((d) => d.name.toLowerCase()));
  for (let n = 1; ; n++) {
    const file = n === 1 ? `${name}.md` : `${name} ${n}.md`;
    if (file.toLowerCase() === current?.toLowerCase() || !names.has(file.toLowerCase())) return file;
  }
}

// ---------------------------------------------------------------------------
// Desktop

const desktopStore: Store = {
  list: async () => (await invoke('docs_list')) as Doc[],
  create: async (text = '') => (await invoke('docs_create', { text })) as Doc,
  read: async (id) => (await invoke('docs_read', { id })) as string,
  write: async (id, text, base) => (await invoke('docs_write', { id, text, base })) as Written,
  rename: async (id, name) => (await invoke('docs_rename', { id, name })) as Doc,
  trash: async (id) => void (await invoke('docs_trash', { id })),
  discard: async (id) => void (await invoke('docs_discard', { id })),
  stat: async (id) => ((await invoke('docs_stat', { id }).catch(() => null)) as Doc | null),
  reopen: async (id) => ((await invoke('docs_reopen', { id }).catch(() => null)) as Doc | null),
  state: async () => ((await invoke('docs_state')) ?? {}) as WorkspaceState,
  saveState: async (state) => void (await invoke('docs_save_state', { state })),
};

// ---------------------------------------------------------------------------
// Browser: IndexedDB `kalkuel`, stores `docs` and `state`

type Row = Doc & { text: string; pinned: boolean; handle?: FileHandle };

let opening: Promise<IDBDatabase> | undefined;
function db() {
  opening ??= new Promise((resolve, reject) => {
    const r = indexedDB.open('kalkuel', 2);
    r.onupgradeneeded = () => {
      const names = r.result.objectStoreNames;
      if (!names.contains('docs')) r.result.createObjectStore('docs', { keyPath: 'id' });
      if (!names.contains('state')) r.result.createObjectStore('state');
      if (!names.contains('themes')) r.result.createObjectStore('themes', { keyPath: 'id' });
    };
    r.onsuccess = () => {
      r.result.onversionchange = () => r.result.close(); // let tests delete the database
      resolve(r.result);
    };
    r.onerror = () => reject(r.error);
  });
  return opening;
}

async function run<T>(name: 'docs' | 'state' | 'themes', mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const tx = (await db()).transaction(name, mode);
  const r = fn(tx.objectStore(name));
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve(r.result);
    tx.onerror = tx.onabort = () => reject(tx.error ?? r.error);
  });
}

/** Imported own themes (browser): the file's text, checked again when it is loaded. */
export type ThemeRow = { id: string; file: string; text: string };
export const themeRows = () => run('themes', 'readonly', (s) => s.getAll() as IDBRequest<ThemeRow[]>);
export const putThemeRow = (r: ThemeRow) => run('themes', 'readwrite', (s) => s.put(r));
export const deleteThemeRow = (id: string) => run('themes', 'readwrite', (s) => s.delete(id));

const rows = () => run('docs', 'readonly', (s) => s.getAll() as IDBRequest<Row[]>);
const row = async (id: string) => {
  const r = await run('docs', 'readonly', (s) => s.get(id) as IDBRequest<Row | undefined>);
  if (!r) throw new Error(`no document ${id}`);
  return r;
};
const put = async (r: Row): Promise<Doc> => {
  await run('docs', 'readwrite', (s) => s.put(r));
  return toDoc(r);
};
const toDoc = (r: Row): Doc => ({ id: r.id, name: r.name, external: Boolean(r.handle), modified: r.modified });
/** Files with a handle are from elsewhere: not part of the list of the store. */
const own = (all: Row[]) => all.filter((r) => !r.handle);
const newId = () => crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

const browserStore: Store = {
  async list() {
    return own(await rows())
      .sort((a, b) => b.modified - a.modified)
      .map(toDoc);
  },
  async create(text = '') {
    const name = uniqueName(deriveName(text), own(await rows()));
    return put({ id: newId(), name, text, modified: Date.now(), pinned: false, external: false });
  },
  async read(id) {
    return (await row(id)).text;
  },
  async write(id, text) {
    const r = await row(id);
    if (r.handle) {
      // in place; without permission (after a reload) the text stays in the store only
      if ((await r.handle.queryPermission?.({ mode: 'readwrite' })) === 'granted') {
        const w = await r.handle.createWritable();
        await w.write(text);
        await w.close();
      }
      return put({ ...r, text, modified: Date.now() });
    }
    const name = r.pinned ? r.name : uniqueName(deriveName(text), own(await rows()), r.name);
    return put({ ...r, name, text, modified: Date.now() });
  },
  async rename(id, name) {
    const r = await row(id);
    const file = uniqueName(cleanName(name.replace(/\.md$/, '')), own(await rows()), r.name);
    return put({ ...r, name: file, pinned: true });
  },
  async trash(id) {
    await run('docs', 'readwrite', (s) => s.delete(id));
  },
  async discard(id) {
    await run('docs', 'readwrite', (s) => s.delete(id));
  },
  async stat(id) {
    const r = await run('docs', 'readonly', (s) => s.get(id) as IDBRequest<Row | undefined>);
    return r ? toDoc(r) : null;
  },
  async reopen(id) {
    return browserStore.stat(id);
  },
  async attach(name, text, handle) {
    return put({ id: newId(), name, text, modified: Date.now(), pinned: true, external: true, handle });
  },
  async state() {
    return ((await run('state', 'readonly', (s) => s.get('workspace'))) ?? {}) as WorkspaceState;
  },
  async saveState(state) {
    await run('state', 'readwrite', (s) => s.put(state, 'workspace'));
  },
};

export const store: Store = inTauri ? desktopStore : browserStore;
