import type { StackState, VizState } from '../../core/types';
import { flash } from '../motion';
import type { View } from './types';

interface Row {
  cell: HTMLElement;
  val: HTMLElement;
  ptr: HTMLElement;
}

export class StackView implements View {
  el = document.createElement('div');
  private rows: Row[] = [];
  private footer = document.createElement('div');
  private last: StackState;

  constructor(initial: StackState) {
    this.last = initial;
    this.el.className = 'stack-view';
    const col = document.createElement('div');
    col.className = 'stack-col';
    const cap = initial.data.length;
    const caption = document.createElement('div');
    caption.className = 'ds-caption';
    caption.textContent = 'data[ ] array inside the stack';
    for (let i = cap - 1; i >= 0; i--) {
      const row = document.createElement('div');
      row.className = 'stack-row';
      const idx = document.createElement('span');
      idx.className = 'stack-idx';
      idx.textContent = String(i);
      const cell = document.createElement('div');
      cell.className = 'cell empty';
      const val = document.createElement('span');
      cell.append(val);
      const ptr = document.createElement('span');
      ptr.className = 'stack-ptr';
      row.append(idx, cell, ptr);
      col.append(row);
      this.rows[i] = { cell, val, ptr };
    }
    this.footer.className = 'ds-footer';
    this.el.append(caption, col, this.footer);
  }

  relayout(): void {
    this.render(this.last, false);
  }

  render(state: VizState, animate = true): void {
    if (state.kind !== 'stack') return;
    this.last = state;
    state.data.forEach((val, i) => {
      const r = this.rows[i];
      const live = i <= state.top;
      const stale = !live && val !== null;
      r.cell.className = 'cell ' + (live ? 'live' : stale ? 'stale' : 'empty') + (i === state.top ? ' is-top' : '');
      r.val.textContent = val === null ? '' : String(val);
      r.ptr.textContent = i === state.top ? '◀ top' : '';
      r.cell.title = live ? `data[${i}] = ${val}` : stale ? `data[${i}] = ${val} (old value, ignored)` : `data[${i}] is empty`;
    });
    this.footer.innerHTML =
      state.top === -1
        ? '<b>top = -1</b> &nbsp;The stack is empty'
        : `<b>top = ${state.top}</b> &nbsp;${state.top + 1} of ${state.data.length} slots used`;
    if (animate && state.flash) flash(this.rows[state.flash.index]?.cell, state.flash.type);
  }
}
