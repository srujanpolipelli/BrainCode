import type { ArrayState, Mark, VizState } from '../../core/types';
import { esc } from '../../core/format';
import type { View } from './types';

const GAP = 8;
const CHIP_H = 26;
const LIFT_LABEL: Partial<Record<Mark, string>> = {
  compare: 'comparing',
  swap: 'swapping',
  sorted: 'sorted',
  pivot: 'pivot',
  found: 'found',
  active: 'current',
  min: 'smallest so far',
  dim: 'ruled out',
  lift: 'key (picked up)',
};

interface Slot {
  wrap: HTMLElement;
  bar: HTMLElement;
  val: HTMLElement;
}

export class ArrayView implements View {
  el = document.createElement('div');
  private bars = document.createElement('div');
  private idxRow = document.createElement('div');
  private ptrRow = document.createElement('div');
  private auxRow = document.createElement('div');
  private slots = new Map<number, Slot>();
  private idxCells: HTMLElement[] = [];
  private chips = new Map<string, HTMLElement>();
  private maxV: number;
  private last: ArrayState;

  constructor(initial: ArrayState, hasAux: boolean) {
    this.last = initial;
    this.maxV = Math.max(...initial.items.map((i) => i.v), 1e-9);
    this.el.className = 'array-view' + (hasAux ? ' has-aux' : '');
    this.bars.className = 'bars';
    this.idxRow.className = 'idx-row';
    this.ptrRow.className = 'ptr-row';
    this.auxRow.className = 'aux-row';
    this.auxRow.hidden = !hasAux;
    this.auxRow.style.minHeight = hasAux ? '86px' : '0';
    this.el.append(this.bars, this.idxRow, this.ptrRow, this.auxRow);

    for (const it of initial.items) {
      const wrap = document.createElement('div');
      wrap.className = 'slot';
      const inner = document.createElement('div');
      inner.className = 'slot-inner';
      const val = document.createElement('span');
      val.className = 'slot-val';
      const bar = document.createElement('div');
      bar.className = 'bar';
      inner.append(val, bar);
      wrap.append(inner);
      this.bars.append(wrap);
      this.slots.set(it.id, { wrap, bar, val });
    }
    initial.items.forEach((_, i) => {
      const c = document.createElement('span');
      c.className = 'idx-cell';
      c.textContent = String(i);
      this.idxRow.append(c);
      this.idxCells.push(c);
    });
  }

  relayout(): void {
    this.render(this.last, false);
  }

  render(state: VizState, _animate = true): void {
    if (state.kind !== 'array') return;
    this.last = state;
    const n = state.items.length;
    const W = this.el.clientWidth || 640;
    const H = this.bars.clientHeight || 250;
    const w = Math.max(28, Math.min(68, Math.floor((W - 16) / n) - GAP));
    const total = n * (w + GAP) - GAP;
    const x0 = Math.max(0, (W - total) / 2);
    const xOf = (i: number) => x0 + i * (w + GAP);
    for (const it of state.items) this.maxV = Math.max(this.maxV, it.v);

    state.items.forEach((it, i) => {
      const s = this.slots.get(it.id);
      if (!s) return;
      const mark = state.marks[i];
      s.wrap.className = 'slot' + (mark ? ' m-' + mark : '');
      s.wrap.style.width = w + 'px';
      s.wrap.style.transform = `translateX(${xOf(i)}px)`;
      s.bar.style.height = 14 + (Math.max(0, it.v) / this.maxV) * (H - 14 - 30) + 'px';
      s.val.textContent = it.label ?? String(it.v);
      s.wrap.title = `index ${i}: ${it.v}${mark && LIFT_LABEL[mark] ? ' (' + LIFT_LABEL[mark] + ')' : ''}`;
    });

    this.idxCells.forEach((c, i) => {
      c.style.width = w + 'px';
      c.style.transform = `translateX(${xOf(i)}px)`;
    });

    // Pointer chips: one per label, stacked when several share an index.
    const perIndex = new Map<number, number>();
    const seen = new Set<string>();
    for (const p of state.pointers) {
      const level = perIndex.get(p.index) ?? 0;
      perIndex.set(p.index, level + 1);
      let chip = this.chips.get(p.label);
      if (!chip) {
        chip = document.createElement('span');
        chip.className = 'ptr-chip';
        chip.innerHTML = `<i aria-hidden="true">▲</i>${esc(p.label)}`;
        this.ptrRow.append(chip);
        this.chips.set(p.label, chip);
        // First appearance: start in place so it fades in rather than flying from the left edge.
        chip.style.transition = 'none';
        chip.style.transform = `translate(${xOf(p.index) + w / 2}px, ${level * CHIP_H}px) translateX(-50%)`;
        void chip.offsetWidth;
        chip.style.transition = '';
      }
      chip.classList.remove('gone');
      chip.style.transform = `translate(${xOf(p.index) + w / 2}px, ${level * CHIP_H}px) translateX(-50%)`;
      seen.add(p.label);
    }
    for (const [label, chip] of this.chips) if (!seen.has(label)) chip.classList.add('gone');

    if (!this.auxRow.hidden) this.renderAux(state);
  }

  private renderAux(state: ArrayState): void {
    const aux = state.aux;
    if (!aux) {
      this.auxRow.replaceChildren();
      return;
    }
    const title = document.createElement('div');
    title.className = 'aux-title';
    title.textContent = aux.title + ' (helper array)';
    const row = document.createElement('div');
    row.className = 'aux-cells';
    aux.cells.forEach((c, i) => {
      const cell = document.createElement('span');
      cell.className = 'aux-cell' + (aux.hl === i ? ' hl' : '') + (c === null ? ' empty' : '');
      cell.innerHTML = `<small>${i}</small>${c === null ? '' : c}`;
      row.append(cell);
    });
    this.auxRow.replaceChildren(title, row);
  }
}
