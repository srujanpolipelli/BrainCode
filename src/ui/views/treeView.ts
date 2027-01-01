import type { TreeState, VizState } from '../../core/types';
import { esc } from '../../core/format';
import type { View } from './types';

const XS = 54;
const YS = 66;
const R = 20;
const PAD = 28;
const TOP = 54;
const SVG_NS = 'http://www.w3.org/2000/svg';

/** Draws binary trees (and heaps) with plain SVG. Nodes slide to their new place; the lines are redrawn. */
export class TreeView implements View {
  el = document.createElement('div');
  private scroll = document.createElement('div');
  private svg = document.createElementNS(SVG_NS, 'svg');
  private edges = document.createElementNS(SVG_NS, 'g');
  private nodesG = document.createElementNS(SVG_NS, 'g');
  private chipsG = document.createElementNS(SVG_NS, 'g');
  private footer = document.createElement('div');
  private nodeEls = new Map<number, { g: SVGGElement; text: SVGTextElement; circle: SVGCircleElement; title: SVGTitleElement }>();
  private last: TreeState;

  constructor(initial: TreeState) {
    this.last = initial;
    this.el.className = 'tree-view';
    this.scroll.className = 'tree-scroll';
    this.svg.setAttribute('class', 'tree-svg');
    this.svg.setAttribute('role', 'img');
    this.svg.setAttribute('aria-label', 'A tree drawn from your program');
    this.edges.setAttribute('class', 'tree-edges');
    this.svg.append(this.edges, this.nodesG, this.chipsG);
    this.scroll.append(this.svg);
    this.footer.className = 'ds-footer';
    this.el.append(this.scroll, this.footer);
  }

  relayout(): void {
    this.render(this.last);
  }

  render(state: VizState): void {
    if (state.kind !== 'tree') return;
    this.last = state;
    const byId = new Map(state.nodes.map((n) => [n.id, n]));
    const pos = new Map<number, { xi: number; depth: number }>();
    const visiting = new Set<number>();
    let xi = 0;
    let maxDepth = 0;
    const place = (id: number | null, depth: number): void => {
      if (id === null || !byId.has(id) || pos.has(id) || visiting.has(id)) return;
      visiting.add(id);
      const n = byId.get(id)!;
      place(n.left, depth + 1);
      pos.set(id, { xi: xi++, depth });
      maxDepth = Math.max(maxDepth, depth);
      place(n.right, depth + 1);
    };
    state.roots.forEach((r, i) => {
      if (i > 0) xi += 1;
      place(r, 0);
    });
    // nodes that no root reaches (should not happen) still get a place
    for (const n of state.nodes) if (!pos.has(n.id)) place(n.id, 0);

    const width = Math.max(this.scroll.clientWidth || 300, PAD * 2 + Math.max(xi, 1) * XS);
    const used = PAD * 2 + Math.max(xi, 1) * XS;
    const offset = (width - used) / 2;
    const px = (id: number): number => offset + PAD + XS / 2 + pos.get(id)!.xi * XS - XS / 2 + XS / 2;
    const py = (id: number): number => TOP + pos.get(id)!.depth * YS;
    const height = TOP + maxDepth * YS + R + 26;
    this.svg.setAttribute('width', String(width));
    this.svg.setAttribute('height', String(height));

    // edges
    let edgeSvg = '';
    for (const n of state.nodes) {
      if (!pos.has(n.id)) continue;
      for (const c of [n.left, n.right]) {
        if (c !== null && pos.has(c)) edgeSvg += `<line x1="${px(n.id)}" y1="${py(n.id)}" x2="${px(c)}" y2="${py(c)}"/>`;
      }
    }
    this.edges.innerHTML = edgeSvg;

    // nodes
    for (const [id, el] of this.nodeEls) {
      if (!byId.has(id)) {
        el.g.remove();
        this.nodeEls.delete(id);
      }
    }
    for (const n of state.nodes) {
      if (!pos.has(n.id)) continue;
      let el = this.nodeEls.get(n.id);
      if (!el) {
        const g = document.createElementNS(SVG_NS, 'g');
        const circle = document.createElementNS(SVG_NS, 'circle');
        circle.setAttribute('r', String(R));
        const text = document.createElementNS(SVG_NS, 'text');
        text.setAttribute('text-anchor', 'middle');
        text.setAttribute('dy', '0.35em');
        const title = document.createElementNS(SVG_NS, 'title');
        g.append(circle, text, title);
        this.nodesG.append(g);
        g.style.transition = 'none';
        g.style.transform = `translate(${px(n.id)}px, ${py(n.id)}px)`;
        void (g as unknown as HTMLElement).getBoundingClientRect();
        g.style.transition = '';
        el = { g, text, circle, title };
        this.nodeEls.set(n.id, el);
      }
      el.g.setAttribute('class', 'tnode' + (state.hl.includes(n.id) ? ' hl' : ''));
      el.g.style.transform = `translate(${px(n.id)}px, ${py(n.id)}px)`;
      const label = n.label.length > 5 ? n.label.slice(0, 4) + '…' : n.label;
      el.text.textContent = label;
      el.text.style.fontSize = n.label.length > 3 ? '11px' : '';
      el.g.setAttribute('aria-label', n.label);
      el.title.textContent = n.label;
    }

    // pointer chips above nodes
    const byNode = new Map<number, string[]>();
    const nulls: string[] = [];
    for (const [name, id] of Object.entries(state.pointers)) {
      if (id === null || !pos.has(id)) nulls.push(name);
      else byNode.set(id, [...(byNode.get(id) ?? []), name]);
    }
    let chips = '';
    for (const [id, names] of byNode) {
      const text = names.join(', ');
      const w = text.length * 7 + 18;
      chips += `<g transform="translate(${px(id)},${py(id) - R - 14})"><rect x="${-w / 2}" y="-10" width="${w}" height="20" rx="10" class="tchip"/><text text-anchor="middle" dy="0.35em" class="tchip-text">${esc(text)}</text></g>`;
    }
    this.chipsG.innerHTML = chips;

    const n = state.nodes.length;
    this.footer.innerHTML =
      n === 0 ? 'The tree is empty' : `<b>${n} node${n === 1 ? '' : 's'}</b>`;
    if (nulls.length) this.footer.innerHTML += ` &nbsp;|&nbsp; ${nulls.map((x) => `<b>${esc(x)}</b> = null`).join(', ')}`;
  }
}
