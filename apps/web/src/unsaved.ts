import { inTauri, invoke } from './files';

export type Choice = 'save' | 'discard' | 'cancel';

/**
 * Ask what to do with unsaved text before it is replaced or the window closes.
 * Desktop: a native dialog (Save / Don't Save / Cancel). Browser: `confirm()` (Discard / Cancel).
 * `window.__kalkuelAskUnsaved` replaces the dialog in tests.
 */
export async function askUnsaved(name: string): Promise<Choice> {
  const hook = (window as unknown as { __kalkuelAskUnsaved?: (name: string) => Choice | Promise<Choice> }).__kalkuelAskUnsaved;
  if (hook) return hook(name);
  if (inTauri) return (await invoke('ask_unsaved', { name })) as Choice;
  return confirm(`Discard unsaved changes to ${name}?`) ? 'discard' : 'cancel';
}
