/**
 * Everything the toolbar, the native menu and the keyboard do, in one list.
 * The ids are the native menu's item ids. `main.ts` hands in what each command does.
 * No DOM in here, so tests can read the list.
 */
export type Command = {
  id: string;
  title: string;
  /** `Mod` is ⌘ on a Mac, Ctrl elsewhere. */
  shortcut?: string;
  /** Switches show their state (settings page, palette). */
  toggle?: boolean;
};

export const COMMANDS: Command[] = [
  { id: 'new', title: 'New Tab', shortcut: 'Mod+T' },
  { id: 'close_tab', title: 'Close Tab', shortcut: 'Mod+W' },
  { id: 'reopen_tab', title: 'Reopen Closed Tab', shortcut: 'Mod+Shift+T' },
  { id: 'next_tab', title: 'Next Tab', shortcut: 'Ctrl+Tab' },
  { id: 'prev_tab', title: 'Previous Tab', shortcut: 'Ctrl+Shift+Tab' },
  { id: 'open', title: 'Open…', shortcut: 'Mod+O' },
  { id: 'save', title: 'Save', shortcut: 'Mod+S' },
  { id: 'save_as', title: 'Save as…', shortcut: 'Mod+Shift+S' },
  { id: 'choose_folder', title: 'Choose Documents Folder…' },
  { id: 'sample', title: 'Example' },
  { id: 'preview', title: 'Live Preview', toggle: true },
  { id: 'results', title: 'Results', toggle: true },
  { id: 'minimap', title: 'Minimap', toggle: true },
  { id: 'toolbar_always', title: 'Toolbar: Always' },
  { id: 'toolbar_reveal', title: 'Toolbar: Reveal' },
  { id: 'toolbar_off', title: 'Toolbar: Off' },
  { id: 'show_toolbar', title: 'Show Toolbar', shortcut: 'Mod+Shift+B' },
  { id: 'palette', title: 'Command Palette…', shortcut: 'Mod+K' },
  { id: 'appearance', title: 'Appearance…' },
  { id: 'settings', title: 'Settings…', shortcut: 'Mod+,' },
  { id: 'mode_auto', title: 'Mode: Auto' },
  { id: 'mode_light', title: 'Mode: Light' },
  { id: 'mode_dark', title: 'Mode: Dark' },
  { id: 'next_theme', title: 'Next Theme' },
  { id: 'zoom_in', title: 'Bigger', shortcut: 'Mod++' },
  { id: 'zoom_out', title: 'Smaller', shortcut: 'Mod+-' },
  { id: 'zoom_reset', title: 'Actual Size', shortcut: 'Mod+0' },
];

type Handler = { run: () => void; checked?: () => boolean };
let handlers: Record<string, Handler> = {};

export const setHandlers = (h: Record<string, Handler>) => void (handlers = h);
export const run = (id: string) => handlers[id]?.run();
export const checked = (id: string) => handlers[id]?.checked?.() ?? false;

/** `Mod+Shift+S` as the user knows it: ⌘⇧S on a Mac, Ctrl+Shift+S elsewhere. */
export function shortcutLabel(shortcut: string, mac = /Mac/.test(navigator.platform)): string {
  if (!mac) return shortcut.replace('Mod', 'Ctrl');
  return shortcut.replace('Mod+', '⌘').replace('Ctrl+', '⌃').replace('Shift+', '⇧');
}
