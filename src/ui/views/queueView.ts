import type { QueueState, VizState } from '../../core/types';
import { flash } from '../motion';
import type { View } from './types';

interface Slot {
  cell: HTMLElement;
  val: HTMLElement;
  ptrs: HTMLElement;
}

export class QueueView implements View {
  el = document.createElement('div');
  private slots: Slot[] = [];
  private footer = document.createElement('div');
  private last: QueueState;

  constructor(initial: QueueState) {
    this.last = initial;
    this.el.className = 'queue-view';
    const caption = document.createElement('div');
    caption.className = 'ds-caption';
    caption.textContent = 'data[ ] array inside the queue (circular: after the last slot comes slot 0 again)';
    const row = document.createElement('div');
    row.className = 'queue-row';
    initial.data.forEach((_, i) => {
      const slot = document.createElement('div');
      slot.className = 'queue-slot';
      const idx = document.createElement('span');
      idx.className = 'queue-idx';
      idx.textContent = String(i);
      const cell = document.createElement('div');
      cell.className = 'cell empty';
      const val = document.createElement('span');
      cell.append(val);
      const ptrs = document.createElement('div');
      ptrs.className = 'queue-ptrs';
      slot.append(idx, cell, ptrs);
      row.append(slot);
      this.slots.push({ cell, val, ptrs });
    });
    this.footer.className = 'ds-footer';
    this.el.append(caption, row, this.footer);
  }

  relayout(): void {
    this.render(this.last, false);
  }

  render(state: VizState, animate = true): void {
    if (state.kind !== 'queue') return;
    this.last = state;
    const cap = state.data.length;
    state.data.forEach((val, i) => {
      const s = this.slots[i];
      const offset = (i - state.front + cap) % cap;
      const live = offset < state.size;
      const stale = !live && val !== null;
      s.cell.className = 'cell ' + (live ? 'live' : stale ? 'stale' : 'empty');
      s.val.textContent = val === null ? '' : String(val);
      const chips: string[] = [];
      if (i === state.front) chips.push('<span class="ptr-chip static">▲ front</span>');
      if (i === state.rear) chips.push('<span class="ptr-chip static alt">▲ rear</span>');
      s.ptrs.innerHTML = chips.join('');
      s.cell.title = live ? `data[${i}] = ${val}` : stale ? `data[${i}] = ${val} (old value, ignored)` : `data[${i}] is empty`;
    });
    this.footer.innerHTML = `<b>size = ${state.size}</b> &nbsp;of ${cap} slots &nbsp;|&nbsp; front = ${state.front}, rear = ${state.rear}${state.rear === -1 ? ' (nothing added yet)' : ''}`;
    if (animate && state.flash && state.flash.index >= 0) flash(this.slots[state.flash.index]?.cell, state.flash.type);
  }
}
