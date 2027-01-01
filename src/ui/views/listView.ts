import type { ListNodeState, ListState, VizState } from '../../core/types';
import { esc } from '../../core/format';
import { motion } from '../motion';
import type { View } from './types';

const NODE_W = 92;
const NODE_H = 44;
const STRIDE = 140;
const LEFT = 116;
const ROW1 = 52;
const ROW2 = 142;
const HEIGHT = ROW2 + NODE_H + 14;

interface Pos {
  x: number;
  y: number;
}

export class ListView implements View {
  el = document.createElement('div');
  private canvas = document.createElement('div');
  private svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  private headBox = document.createElement('div');
  private note = document.createElement('div');
  private nodeEls = new Map<number, HTMLElement>();
  private last: ListState;

  constructor(initial: ListState) {
    this.last = initial;
    this.el.className = 'list-view';
    this.canvas.className = 'list-canvas';
    this.canvas.style.height = HEIGHT + 'px';
    this.svg.setAttribute('class', 'list-arrows');
    this.svg.setAttribute('aria-hidden', 'true');
    this.headBox.className = 'head-box';
    this.headBox.textContent = 'head';
    this.headBox.style.transform = `translate(8px, ${ROW1}px)`;
    this.note.className = 'ds-footer';
    this.canvas.append(this.svg, this.headBox);
    const scroller = document.createElement('div');
    scroller.className = 'list-scroll';
    scroller.append(this.canvas);
    const hint = document.createElement('div');
    hint.className = 'ds-caption';
    hint.textContent = 'Top row: nodes you can reach from head. Bottom row: nodes that are new (not linked yet) or removed.';
    this.el.append(hint, scroller, this.note);
  }

  relayout(): void {
    this.render(this.last, false);
  }

  render(state: VizState, _animate = true): void {
    if (state.kind !== 'list') return;
    this.last = state;
    this.headBox.textContent = state.headLabel ?? 'head';
    const byId = new Map<number, ListNodeState>(state.nodes.map((n) => [n.id, n]));

    // Order of nodes reachable from head.
    const chain: number[] = [];
    const seen = new Set<number>();
    for (let cur = state.head; cur !== null && !seen.has(cur) && byId.has(cur); cur = byId.get(cur)!.next) {
      seen.add(cur);
      chain.push(cur);
    }
    const pos = new Map<number, Pos>();
    chain.forEach((id, i) => pos.set(id, { x: LEFT + i * STRIDE, y: ROW1 }));
    let maxCol = chain.length;
    for (const n of state.nodes) {
      if (pos.has(n.id)) continue;
      pos.set(n.id, { x: LEFT + n.slot * STRIDE, y: ROW2 });
      maxCol = Math.max(maxCol, n.slot + 1);
    }
    this.canvas.style.width = Math.max(this.el.clientWidth - 2, LEFT + (maxCol + 0.3) * STRIDE) + 'px';
    this.svg.setAttribute('width', this.canvas.style.width);
    this.svg.setAttribute('height', String(HEIGHT));

    // Pointer labels per node.
    const labels = new Map<number, string[]>();
    const nullPtrs: string[] = [];
    for (const [name, id] of Object.entries(state.pointers)) {
      if (id === null || !byId.has(id)) {
        nullPtrs.push(name);
        continue;
      }
      labels.set(id, [...(labels.get(id) ?? []), name]);
    }

    // Create, update and remove node elements.
    for (const [id, el] of this.nodeEls) {
      if (byId.has(id)) continue;
      this.nodeEls.delete(id);
      if (motion.on) {
        el.classList.add('leaving');
        setTimeout(() => el.remove(), 320);
      } else el.remove();
    }
    for (const n of state.nodes) {
      const p = pos.get(n.id)!;
      let el = this.nodeEls.get(n.id);
      let isNew = false;
      if (!el) {
        isNew = true;
        el = document.createElement('div');
        el.innerHTML = '<span class="n-val"></span><span class="n-next"></span><div class="chips"></div>';
        this.canvas.append(el);
        this.nodeEls.set(n.id, el);
        el.style.transition = 'none';
        el.style.transform = `translate(${p.x}px, ${p.y}px)`;
        void el.offsetWidth;
        el.style.transition = '';
      }
      const floating = !seen.has(n.id);
      const ptrNames = labels.get(n.id) ?? [];
      el.className =
        'node' +
        (floating ? (n.removed ? ' removed' : ' fresh') : '') +
        (state.found === n.id ? ' found' : '') +
        (ptrNames.length ? ' has-ptr' : '') +
        (isNew ? ' entering' : '');
      if (isNew) {
        const created = el;
        void created.offsetWidth;
        requestAnimationFrame(() => created.classList.remove('entering'));
      }
      el.style.transform = `translate(${p.x}px, ${p.y}px)`;
      (el.children[0] as HTMLElement).textContent = n.label ?? String(n.v);
      (el.children[1] as HTMLElement).className = 'n-next' + (n.next === null ? ' null' : '');
      (el.children[2] as HTMLElement).innerHTML = ptrNames.length
        ? `<span class="chip">${ptrNames.map(esc).join(', ')}</span>`
        : '';
      el.title = floating ? (n.removed ? `${n.v} (removed from the list)` : `${n.v} (new node, not linked yet)`) : `node ${n.v}`;
    }

    // Arrows.
    let svg = '<defs><marker id="ah" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="currentColor"/></marker></defs>';
    const arrow = (d: string) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="2" marker-end="url(#ah)"/>`;
    if (state.head !== null && pos.has(state.head)) {
      const t = pos.get(state.head)!;
      svg += arrow(`M 78 ${ROW1 + NODE_H / 2} L ${t.x - 3} ${t.y + NODE_H / 2}`);
    } else {
      svg += `<text x="86" y="${ROW1 + NODE_H / 2 + 5}" class="null-text">null</text>`;
    }
    for (const n of state.nodes) {
      if (n.next === null) continue;
      const s = pos.get(n.id);
      const t = pos.get(n.next);
      if (!s || !t) continue;
      const sx = s.x + NODE_W - 18;
      const sy = s.y + NODE_H / 2;
      if (t.x >= s.x + NODE_W + 10) {
        const ex = t.x - 3;
        const ey = t.y + NODE_H / 2;
        svg += arrow(`M ${sx} ${sy} C ${sx + 40} ${sy}, ${ex - 40} ${ey}, ${ex} ${ey}`);
      } else if (t.y < s.y) {
        const ex = t.x + NODE_W / 2;
        const ey = t.y + NODE_H + 3;
        svg += arrow(`M ${sx} ${sy} C ${sx + 50} ${sy}, ${ex} ${ey + 60}, ${ex} ${ey}`);
      } else {
        const ex = t.x + NODE_W / 2;
        const ey = t.y - 3;
        svg += arrow(`M ${sx} ${sy} C ${sx + 50} ${sy}, ${ex} ${ey - 60}, ${ex} ${ey}`);
      }
    }
    this.svg.innerHTML = svg;

    const count = chain.length;
    this.note.innerHTML =
      `<b>${count} node${count === 1 ? '' : 's'}</b> in the list` +
      (nullPtrs.length ? ` &nbsp;|&nbsp; ${nullPtrs.map((n) => `<b>${esc(n)}</b> = null`).join(', ')}` : '');
  }
}
