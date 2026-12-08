import { COMMANDS, checked, run, shortcutLabel } from './commands';
import { bindControls, current, onChange, renderInto, togglePopover } from './appearance';

/** The settings page: a panel over the whole window. Appearance shares its controls with the popover. */
let page: HTMLElement | null = null;

const VIEW = COMMANDS.filter((c) => c.toggle);

function build(): HTMLElement {
  const el = document.createElement('div');
  el.id = 'settings';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', 'Settings');
  el.tabIndex = -1;
  el.innerHTML = `
    <div class="st-head"><h1>Settings</h1><button type="button" class="st-close" aria-label="Close settings" title="Close (Esc)">×</button></div>
    <div class="st-body">
      <section><h2>Appearance</h2><div id="st-appearance"></div></section>
      <section><h2>View</h2><div class="st-view"></div></section>
      <section><h2>Keyboard</h2><dl class="st-keys"></dl></section>
    </div>`;
  const view = el.querySelector('.st-view')!;
  for (const c of VIEW) {
    const label = document.createElement('label');
    label.className = 'toggle';
    label.innerHTML = `<input type="checkbox" role="switch" data-cmd="${c.id}" /><span>${c.title}</span>`;
    view.append(label);
  }
  view.insertAdjacentHTML(
    'afterbegin',
    `<label class="st-select">Toolbar <select id="st-toolbar"><option value="always">Always</option><option value="reveal">Reveal</option><option value="off">Off</option></select></label>`,
  );
  const keys = el.querySelector('.st-keys')!;
  for (const c of COMMANDS.filter((c) => c.shortcut)) {
    keys.insertAdjacentHTML('beforeend', `<dt>${c.title}</dt><dd><kbd>${shortcutLabel(c.shortcut!)}</kbd></dd>`);
  }
  el.querySelector('.st-close')!.addEventListener('click', () => toggleSettings(false));
  el.querySelector('.st-view')!.addEventListener('change', (e) => {
    const t = e.target as HTMLElement;
    if (t.id === 'st-toolbar') run(`toolbar_${(t as HTMLSelectElement).value}`);
    const cmd = t.dataset.cmd;
    if (cmd) run(cmd);
    render();
  });
  bindControls(el.querySelector('#st-appearance')!);
  return el;
}

function render() {
  if (!page) return;
  const scroll = page.querySelector('.st-body')!.scrollTop;
  renderInto(page.querySelector('#st-appearance')!, false);
  page.querySelector<HTMLSelectElement>('#st-toolbar')!.value = current().toolbar;
  page.querySelectorAll<HTMLInputElement>('[data-cmd]').forEach((i) => (i.checked = checked(i.dataset.cmd!)));
  page.querySelector('.st-body')!.scrollTop = scroll;
}

function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    e.stopPropagation();
    toggleSettings(false);
  }
}

export const settingsOpen = () => page !== null;

export function toggleSettings(open = !page) {
  if (!open) {
    page?.remove();
    page = null;
    document.removeEventListener('keydown', onKey, true);
    document.querySelector<HTMLElement>('.cm-content')?.focus();
    return;
  }
  if (page) return;
  togglePopover(false); // the popover and the page never show together
  page = build();
  document.body.append(page);
  render();
  page.focus();
  document.addEventListener('keydown', onKey, true);
}

onChange(render);
