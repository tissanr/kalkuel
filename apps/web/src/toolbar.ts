import { inTauri, invoke } from './files';
import { current, onChange } from './appearance';

/**
 * Toolbar modes. `data-toolbar` on <body> (set by appearance.ts) says which one; the class
 * `tb-shown` says the toolbar is visible right now (style.css does the rest).
 * - always: nothing to do. reveal: shown while the mouse moves, hidden again 1.5 s later or on typing;
 *   while hidden it is slid up out of the window and the tab bar moves to the top.
 * - off: no row at all; ⌘⇧B shows it for a while.
 */
const HIDE_AFTER = 1500;
const mac = inTauri && /Mac/.test(navigator.platform);

let shown = false;
let pinned = false; // shown by ⌘⇧B
let hideTimer: number | undefined;
let lights: boolean | null = null;
let msgTimer: number | undefined;

const bar = () => document.querySelector<HTMLElement>('.bar')!;
const mode = () => current().toolbar;

/** The pointer is over the toolbar, a control in it has focus, or a popover/menu is open. */
const held = () =>
  bar().matches(':hover') || bar().contains(document.activeElement) || !!document.querySelector('#appearance, .menu');

function setLights(visible: boolean) {
  if (!mac || lights === visible) return;
  lights = visible;
  void invoke('set_traffic_lights', { visible }).catch(() => {});
}

function render() {
  const visible = mode() === 'always' || shown;
  document.body.classList.toggle('tb-shown', mode() !== 'always' && shown);
  setLights(visible);
}

function show(on: boolean) {
  shown = on;
  render();
}

function later() {
  clearTimeout(hideTimer);
  hideTimer = window.setTimeout(() => {
    if (pinned) return;
    if (held()) return later();
    show(false);
  }, HIDE_AFTER);
}

function reveal() {
  if (mode() === 'always' || pinned) return;
  if (mode() === 'reveal') show(true);
  later();
}

/** ⌘⇧B */
export function showToolbar() {
  if (mode() === 'always') {
    const el = document.getElementById('status-msg')!;
    el.textContent = 'Toolbar is always shown';
    el.hidden = false;
    clearTimeout(msgTimer);
    msgTimer = window.setTimeout(() => (el.hidden = true), 2000);
    return;
  }
  pinned = !(pinned && shown);
  clearTimeout(hideTimer);
  show(pinned);
}

/**
 * Only a real move counts. WebKit (the Linux app) also sends `mousemove` when the page scrolls or
 * changes under a pointer that stands still (typing a new line), and Hyprland when it hides the
 * cursor on a key press; those come with the same position as the last one.
 */
let lastX = NaN;
let lastY = NaN;
function moved(e: MouseEvent) {
  if (e.clientX === lastX && e.clientY === lastY) return false;
  lastX = e.clientX;
  lastY = e.clientY;
  return true;
}

export function initToolbar() {
  // Reveal slides the toolbar up by its own height (it wraps in narrow windows)
  const setHeight = () => document.documentElement.style.setProperty('--bar-h', `${bar().offsetHeight}px`);
  new ResizeObserver(setHeight).observe(bar());
  setHeight();
  // animate only from now on: the start is shown as it is
  requestAnimationFrame(() => requestAnimationFrame(() => document.body.classList.add('tb-anim')));
  document.addEventListener('mousemove', (e) => {
    if (!moved(e)) return;
    if (mode() === 'off') {
      // only the traffic lights come back near the top edge
      if (!shown) setLights(e.clientY < 40);
      return;
    }
    reveal();
  });
  document.addEventListener(
    'keydown',
    (e) => {
      if (mode() !== 'reveal' || pinned || e.metaKey || e.ctrlKey || e.altKey || e.key.length > 1 && e.key !== 'Enter') return;
      clearTimeout(hideTimer);
      if (!held()) show(false);
    },
    true,
  );
  bar().addEventListener('mouseleave', () => {
    if (pinned && shown) {
      clearTimeout(hideTimer);
      hideTimer = window.setTimeout(() => {
        pinned = false;
        show(false);
      }, HIDE_AFTER);
    }
  });
  bar().addEventListener('mouseenter', () => pinned && clearTimeout(hideTimer));
  let last = mode();
  onChange(() => {
    if (mode() === last) return;
    last = mode();
    pinned = false;
    clearTimeout(hideTimer);
    // reveal starts hidden (you are in the settings, not writing; it shows on the next mouse move)
    show(false);
  });
  render();
}
