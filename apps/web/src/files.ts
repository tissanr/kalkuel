// File access: Tauri commands on the desktop, the browser's pickers otherwise.
// main.ts uses only this module.

export type Opened = { name: string; text: string };

type FileHandle = { name: string; getFile(): Promise<File>; createWritable(): Promise<{ write(d: string): Promise<void>; close(): Promise<void> }> };
const w = window as unknown as {
  showOpenFilePicker?: (o: unknown) => Promise<FileHandle[]>;
  showSaveFilePicker?: (o: unknown) => Promise<FileHandle>;
  __TAURI_INTERNALS__?: { invoke(cmd: string, args?: unknown): Promise<unknown> };
};
const pickerTypes = [{ description: 'Markdown', accept: { 'text/markdown': ['.md', '.markdown', '.txt'] } }];

export const isAbort = (e: unknown) => e instanceof DOMException && e.name === 'AbortError';

const tauri = w.__TAURI_INTERNALS__;
const baseName = (p: string) => p.split(/[\\/]/).pop() || p;

let handle: FileHandle | null = null; // browser: file picked or saved
let path: string | null = null; // desktop: file opened at launch

/** True while a file is attached, so Save writes back without asking. */
export const hasFile = () => handle !== null || path !== null;

/** Detach the current file (new document, example). */
export function forgetFile() {
  handle = null;
  path = null;
}

/** Let the user pick a file. Returns null when none was picked. */
export async function openFile(): Promise<Opened | null> {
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
    await tauri.invoke('write_file', { path, text });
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

/** Called with the file the desktop app was started with (`kalkuel-desktop file.md`). */
export function onOpenRequest(cb: (file: Opened) => void) {
  if (!tauri) return;
  void tauri.invoke('launch_file').then((r) => {
    const file = r as [string, string] | null;
    if (!file) return;
    path = file[0];
    cb({ name: baseName(file[0]), text: file[1] });
  });
}
