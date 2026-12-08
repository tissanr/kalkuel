import { COMMANDS, checked, run, shortcutLabel } from './commands';
import { chooseTheme, themeChoices } from './appearance';

/** The command palette (⌘K): commands, themes and open tabs in one searchable list. */
type Item = { key: string; title: string; shortcut?: string; on?: boolean; go: () => void };
type Deps = { tabs: () => { name: string; go: () => void }[]; focusEditor: () => void };

const RECENT_KEY = 'kalkuel:recent-commands';
let deps: Deps;
let box: HTMLElement | null = null;
let shown: Item[] = [];
let sel = 0;

export const initPalette = (d: Deps) => void (deps = d);

function recent(): string[] {
  try {
    const r = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');
    return Array.isArray(r) ? r.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function remember(key: string) {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify([key, ...recent().filter((k) => k !== key)].slice(0, 20)));
  } catch {
    /* storage unavailable */
  }
}

/** Fuzzy match: characters in order. Lower is better; null = no match. Consecutive hits win. */
function score(title: string, q: string): number | null {
  const t = title.toLowerCase();
  let at = -1;
  let s = 0;
  for (const c of q.toLowerCase()) {
    if (c === ' ') continue;
    const i = t.indexOf(c, at + 1);
    if (i < 0) return null;
    s += i === at + 1 ? 0 : 2 + (i - at);
    at = i;
  }
  return s;
}

function items(): Item[] {
  return [
    ...COMMANDS.map((c) => ({
      key: `cmd:${c.id}`,
      title: c.title,
      shortcut: c.shortcut,
      on: c.toggle || c.id.startsWith('toolbar_') ? checked(c.id) : undefined,
      go: () => run(c.id),
    })),
    ...themeChoices().map((t) => ({ key: `theme:${t.id}`, title: `Theme: ${t.name}`, go: () => chooseTheme(t.id) })),
    ...deps.tabs().map((t, i) => ({ key: `tab:${i}:${t.name}`, title: `Go to: ${t.name}`, go: t.go })),
  ];
}

function filter(q: string): Item[] {
  const rank = recent();
  const order = (it: Item) => {
    const i = rank.indexOf(it.key);
    return i < 0 ? rank.length : i;
  };
  return items()
    .map((it, n) => ({ it, n, s: q.trim() ? score(it.title, q) : 0 }))
    .filter((x) => x.s !== null)
    .sort((a, b) => order(a.it) - order(b.it) || a.s! - b.s! || a.n - b.n)
    .map((x) => x.it);
}

function render() {
  const list = box!.querySelector('.pl-list')!;
  list.replaceChildren(
    ...shown.map((it, i) => {
      const li = document.createElement('li');
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', String(i === sel));
      const t = document.createElement('span');
      t.textContent = (it.on ? '✓ ' : '') + it.title;
      li.append(t);
      if (it.shortcut) {
        const k = document.createElement('kbd');
        k.textContent = shortcutLabel(it.shortcut);
        li.append(k);
      }
      li.addEventListener('mousedown', (e) => {
        e.preventDefault();
        choose(i);
      });
      return li;
    }),
  );
  list.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
}

function choose(i: number) {
  const it = shown[i];
  if (!it) return;
  remember(it.key);
  togglePalette(false);
  it.go();
}

export function togglePalette(open = !box) {
  if (!open) {
    if (!box) return;
    box.remove();
    box = null;
    deps.focusEditor();
    return;
  }
  if (box) return;
  box = document.createElement('div');
  box.id = 'palette';
  box.innerHTML = `<div class="pl-box" role="dialog" aria-label="Command palette"><input class="pl-input" type="text" placeholder="Type a command…" aria-label="Search commands" spellcheck="false" autocomplete="off" /><ul class="pl-list" role="listbox"></ul></div>`;
  const input = box.querySelector<HTMLInputElement>('.pl-input')!;
  const update = () => {
    shown = filter(input.value);
    sel = 0;
    render();
  };
  input.addEventListener('input', update);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') togglePalette(false);
    else if (e.key === 'Enter') choose(sel);
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (shown.length) sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + shown.length) % shown.length;
      render();
    } else return;
    e.preventDefault();
    e.stopPropagation();
  });
  box.addEventListener('mousedown', (e) => {
    if (e.target === box) togglePalette(false);
  });
  document.body.append(box);
  update();
  input.focus();
}
