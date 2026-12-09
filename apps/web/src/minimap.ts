import type { Extension } from '@codemirror/state';
import { ViewPlugin, type EditorView, type ViewUpdate } from '@codemirror/view';
import { resultsField } from './calc';

const LINE = 3; // px per document line in the minimap
const COLS = 70; // characters drawn per line (1 px each)
const PAD = 6; // px left of the text

/**
 * A minimap at the right edge of the editor: every line in tiny print (one block per word), headings
 * bolder, a mark in the result colour for lines with a result, the visible part as a shaded box.
 * Colours come from CSS (`#minimap`), so it follows theme and mode. Drawn at most once per frame.
 */
export function minimap(): Extension {
  return ViewPlugin.fromClass(
    class {
      root = document.createElement('div');
      canvas = document.createElement('canvas');
      box = document.createElement('div');
      frame = 0;
      dragging = false;
      watchers: (() => void)[] = [];

      constructor(readonly view: EditorView) {
        this.root.id = 'minimap';
        this.root.setAttribute('aria-hidden', 'true');
        this.box.className = 'mm-box';
        this.root.append(this.canvas, this.box);
        view.dom.after(this.root);

        const at = (e: PointerEvent) => {
          const r = this.root.getBoundingClientRect();
          this.scrollTo(e.clientY - r.top);
        };
        this.root.addEventListener('pointerdown', (e) => {
          this.dragging = true;
          this.root.setPointerCapture(e.pointerId);
          at(e);
        });
        this.root.addEventListener('pointermove', (e) => this.dragging && at(e));
        const stop = () => (this.dragging = false);
        this.root.addEventListener('pointerup', stop);
        this.root.addEventListener('pointercancel', stop);

        const onScroll = () => this.schedule();
        view.scrollDOM.addEventListener('scroll', onScroll, { passive: true });
        this.watchers.push(() => view.scrollDOM.removeEventListener('scroll', onScroll));
        // theme, mode and accent are set on <html>; "auto" follows the system
        const mo = new MutationObserver(onScroll);
        mo.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'data-theme', 'class'] });
        const mq = matchMedia('(prefers-color-scheme: dark)');
        mq.addEventListener('change', onScroll);
        const ro = new ResizeObserver(onScroll);
        ro.observe(this.root);
        this.watchers.push(() => (mo.disconnect(), mq.removeEventListener('change', onScroll), ro.disconnect()));
        // the minimap may be switched on later (body class)
        const bo = new MutationObserver(onScroll);
        bo.observe(document.body, { attributes: true, attributeFilter: ['class'] });
        this.watchers.push(() => bo.disconnect());
        this.schedule();
      }

      update(u: ViewUpdate) {
        if (u.docChanged || u.viewportChanged || u.geometryChanged || u.heightChanged || u.transactions.length) this.schedule();
      }

      destroy() {
        cancelAnimationFrame(this.frame);
        this.watchers.forEach((w) => w());
        this.root.remove();
      }

      schedule() {
        if (!this.frame) this.frame = requestAnimationFrame(() => ((this.frame = 0), this.draw()));
      }

      /** Total height of the document drawn at LINE px per line. */
      get full() {
        return this.view.state.doc.lines * LINE;
      }

      /** How far the minimap's own content is shifted up when it is taller than the minimap. */
      offset(height: number) {
        const s = this.view.scrollDOM;
        const range = s.scrollHeight - s.clientHeight;
        return range > 0 && this.full > height ? (this.full - height) * (s.scrollTop / range) : 0;
      }

      scrollTo(y: number) {
        const s = this.view.scrollDOM;
        const h = this.root.clientHeight;
        const f = (y + this.offset(h)) / this.full;
        s.scrollTop = f * s.scrollHeight - s.clientHeight / 2;
      }

      draw() {
        const w = this.root.clientWidth;
        const h = this.root.clientHeight;
        if (!w || !h) return; // hidden
        const dpr = window.devicePixelRatio || 1;
        if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) {
          this.canvas.width = Math.round(w * dpr);
          this.canvas.height = Math.round(h * dpr);
        }
        const cs = getComputedStyle(this.root);
        const text = cs.color;
        const result = cs.borderTopColor;
        const ctx = this.canvas.getContext('2d')!;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);

        const doc = this.view.state.doc;
        const lines = this.view.state.field(resultsField).lines;
        const off = this.offset(h);
        const first = Math.max(0, Math.floor(off / LINE));
        const last = Math.min(doc.lines - 1, Math.ceil((off + h) / LINE));
        for (let i = first; i <= last; i++) {
          const line = doc.line(i + 1).text;
          const y = i * LINE - off;
          const heading = /^#{1,6}\s/.test(line);
          ctx.fillStyle = text;
          ctx.globalAlpha = heading ? 0.9 : 0.4;
          const hgt = heading ? 2.5 : 1.5;
          const re = /\S+/g;
          let m: RegExpExecArray | null;
          const src = line.slice(0, COLS);
          while ((m = re.exec(src))) ctx.fillRect(PAD + m.index, y, m[0].length, hgt);
          const lr = lines[i];
          if (lr && (lr.text || lr.error)) {
            ctx.fillStyle = result;
            ctx.globalAlpha = 1;
            ctx.fillRect(w - 14, y, 8, 2);
          }
        }

        const s = this.view.scrollDOM;
        if (s.scrollHeight > 0) {
          const k = this.full / s.scrollHeight;
          const top = s.scrollTop * k - off;
          this.box.style.top = `${top}px`;
          this.box.style.height = `${Math.min(h, s.clientHeight * k)}px`;
        }
      }
    },
  );
}
