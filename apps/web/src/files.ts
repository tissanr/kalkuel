// File access: Rust commands (native dialogs) on the desktop, the browser's pickers otherwise.
// main.ts uses only this module.

export type Opened = { name: string; text: string; path?: string };

type FileHandle = { name: string; getFile(): Promise<File>; createWritable(): Promise<{ write(d: string): Promise<void>; close(): Promise<void> }> };
const w = window as unknown as {
  showOpenFilePicker?: (o: unknown) => Promise<FileHandle[]>;
  showSaveFilePicker?: (o: unknown) => Promise<FileHandle>;
  __TAURI_INTERNALS__?: { invoke(cmd: string, args?: unknown): Promise<unknown> };
};
const pickerTypes = [{ description: 'Markdown', accept: { 'text/markdown': ['.md', '.markdown', '.txt'] } }];

export const isAbort = (e: unknown) => e instanceof DOMException && e.name === 'AbortError';

const tauri = w.__TAURI_INTERNALS__;
/** True when running inside the desktop app. */
export const inTauri = Boolean(tauri);
/** Call a Rust command (desktop only). */
export const invoke = (cmd: string, args?: unknown) => tauri!.invoke(cmd, args);
const baseName = (p: string) => p.split(/[\\/]/).pop() || p;

let handle: FileHandle | null = null; // browser: file picked or saved
let path: string | null = null; // desktop: file opened or saved

/** True while a file is attached, so Save writes back without asking. */
export const hasFile = () => handle !== null || path !== null;

/** Detach the current file (new document, example). */
export function forgetFile() {
  handle = null;
  path = null;
}

/** Make `p` the current file (desktop), so Save writes back to it. */
export function attachPath(p: string) {
  handle = null;
  path = p;
}

async function readPath(p: string): Promise<Opened> {
  const text = (await invoke('read_file', { path: p })) as string;
  return { name: baseName(p), text, path: p };
}

/** Let the user pick a file. Returns null when none was picked. */
export async function openFile(): Promise<Opened | null> {
  if (tauri) {
    const p = (await invoke('pick_open')) as string | null;
    if (!p) return null;
    attachPath(p);
    return readPath(p);
  }
  if (w.showOpenFilePicker) {
    [handle] = await w.showOpenFilePicker({ types: pickerTypes });
    path = null;
    const f = await handle.getFile();
    return { name: f.name, text: await f.text() };
  }
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.md,.markdown,.txt,text/markdown,text/plain';
    input.onchange = async () => {
      const f = input.files?.[0];
      if (!f) return resolve(null);
      forgetFile();
      resolve({ name: f.name, text: await f.text() });
    };
    input.click();
  });
}

/** Write back to the current file, or fall through to Save as. Returns the file name. */
export async function saveFile(text: string, suggestedName: string): Promise<string> {
  if (path && tauri) {
    await invoke('write_file', { path, text });
    return baseName(path);
  }
  if (handle) return write(handle, text);
  return saveFileAs(text, suggestedName);
}

async function write(h: FileHandle, text: string) {
  const writable = await h.createWritable();
  await writable.write(text);
  await writable.close();
  return h.name;
}

export async function saveFileAs(text: string, suggestedName: string): Promise<string> {
  if (tauri) {
    const p = (await invoke('pick_save', { suggestedName })) as string | null;
    if (!p) throw new DOMException('cancelled', 'AbortError');
    await invoke('write_file', { path: p, text });
    attachPath(p);
    return baseName(p);
  }
  if (!w.showSaveFilePicker) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/markdown' }));
    a.download = suggestedName;
    a.click();
    URL.revokeObjectURL(a.href);
    return suggestedName;
  }
  handle = await w.showSaveFilePicker({ suggestedName, types: pickerTypes });
  path = null;
  return write(handle, text);
}

/**
 * Called with the files the desktop app is asked to open: the one it was started with, and later
 * ones from a second start or "Open with". The callback decides whether to show the file; if it
 * does, it calls `attachPath(file.path)`.
 */
export function onOpenRequest(cb: (file: Opened) => void) {
  if (!tauri) return;
  const open = (p: string) => void readPath(p).then(cb);
  (w as unknown as { __kalkuelOpen: typeof open }).__kalkuelOpen = open;
  void invoke('launch_file').then((p) => p && open(p as string));
}

/** Called with the id of a native menu item the user chose (desktop). */
export function onMenuCommand(cb: (id: string) => void) {
  if (tauri) (w as unknown as { __kalkuelMenu: typeof cb }).__kalkuelMenu = cb;
}

/** Called when the desktop window is asked to close. */
export function onCloseRequest(cb: () => void) {
  if (tauri) (w as unknown as { __kalkuelClose: typeof cb }).__kalkuelClose = cb;
}
