// Native dialogs and "open this file" requests: Rust commands on the desktop, the browser's
// pickers otherwise. Documents themselves are read and written through store.ts.
import type { Doc } from './store';

/** A file the user picked: on the desktop a document from elsewhere, in the browser its text to import. */
export type Picked = { doc: Doc } | { name: string; text: string };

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

/** Let the user pick a file (desktop: starting in the documents folder). Null when none was picked. */
export async function openFile(): Promise<Picked | null> {
  if (tauri) {
    const doc = (await invoke('pick_open')) as Doc | null;
    return doc && { doc };
  }
  if (w.showOpenFilePicker) {
    const [handle] = await w.showOpenFilePicker({ types: pickerTypes });
    const f = await handle.getFile();
    return { name: f.name, text: await f.text() };
  }
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.md,.markdown,.txt,text/markdown,text/plain';
    input.onchange = async () => {
      const f = input.files?.[0];
      resolve(f ? { name: f.name, text: await f.text() } : null);
    };
    input.click();
  });
}

/** Save a copy of `text` where the user chooses. Returns the file name. */
export async function saveFileAs(text: string, suggestedName: string): Promise<string> {
  if (tauri) {
    const p = (await invoke('pick_save', { suggestedName, text })) as string | null;
    if (!p) throw new DOMException('cancelled', 'AbortError');
    return p.split(/[\\/]/).pop() || p;
  }
  if (!w.showSaveFilePicker) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/markdown' }));
    a.download = suggestedName;
    a.click();
    URL.revokeObjectURL(a.href);
    return suggestedName;
  }
  const handle = await w.showSaveFilePicker({ suggestedName, types: pickerTypes });
  const writable = await handle.createWritable();
  await writable.write(text);
  await writable.close();
  return handle.name;
}

/** The file the desktop app was started with, if any. */
export async function launchFile(): Promise<Doc | null> {
  return tauri ? ((await invoke('launch_file')) as Doc | null) : null;
}

/** Called with files the running desktop app is asked to open (second start, "Open with"). */
export function onOpenRequest(cb: (doc: Doc) => void) {
  if (tauri) (w as unknown as { __kalkuelOpen: typeof cb }).__kalkuelOpen = cb;
}

/** Called with the id of a native menu item the user chose (desktop). */
export function onMenuCommand(cb: (id: string) => void) {
  if (tauri) (w as unknown as { __kalkuelMenu: typeof cb }).__kalkuelMenu = cb;
}

/** Called when the desktop window is asked to close. */
export function onCloseRequest(cb: () => void) {
  if (tauri) (w as unknown as { __kalkuelClose: typeof cb }).__kalkuelClose = cb;
}
