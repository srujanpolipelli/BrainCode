import type { SeqState, VizState } from '../../core/types';
import { esc } from '../../core/format';
import { flash } from '../motion';
import type { View } from './types';

/** An ArrayList, Stack, Queue or Deque drawn as boxes. */
export class SeqView implements View {
  el = document.createElement('div');
  private body = document.createElement('div');
  private footer = document.createElement('div');
  private last: SeqState;
  private prevTotal = -1;

  constructor(initial: SeqState) {
    this.last = initial;
    this.el.className = 'seq-view';
    this.body.className = 'seq-body';
    this.footer.className = 'ds-footer';
    this.el.append(this.body, this.footer);
  }

  relayout(): void {
    this.render(this.last, false);
  }

  render(state: VizState, animate = true): void {
    if (state.kind !== 'seq') return;
    this.last = state;
    const { mode, cells, hl, total } = state;
    const stack = mode === 'stack';
    const order = cells.map((c, i) => ({ c, i }));
    if (stack) order.reverse();
    const cellHtml = order
      .map(({ c, i }) => {
        const cls = 'cell live' + (hl[i] ? ' hl-' + hl[i] : '');
        let tag = '';
        if (stack && i === cells.length - 1) tag = '<span class="seq-tag">◀ top</span>';
        if (!stack && mode === 'queue') {
          if (i === 0) tag = '<span class="seq-tag">▲ front</span>';
          else if (i === cells.length - 1) tag = '<span class="seq-tag alt">▲ rear</span>';
          if (cells.length === 1) tag = '<span class="seq-tag">▲ front, rear</span>';
        }
        if (!stack && mode === 'deque') {
          if (i === 0) tag = '<span class="seq-tag">▲ front</span>';
          else if (i === cells.length - 1) tag = '<span class="seq-tag alt">▲ back</span>';
          if (cells.length === 1) tag = '<span class="seq-tag">▲ front, back</span>';
        }
        return `<div class="seq-item"><span class="seq-idx">${i}</span><div class="${cls}" title="index ${i}">${esc(c.length > 9 ? c.slice(0, 8) + '…' : c)}</div>${tag}</div>`;
      })
      .join('');
    const more = total > cells.length ? `<div class="seq-more">+${total - cells.length} more</div>` : '';
    this.body.className = 'seq-body ' + (stack ? 'vertical' : 'horizontal');
    this.body.innerHTML = total === 0 ? '<div class="seq-empty">empty</div>' : stack ? more + cellHtml : cellHtml + more;
    this.footer.innerHTML = `<b>size = ${total}</b>`;
    if (animate && this.prevTotal >= 0 && total > this.prevTotal) {
      const w = Object.entries(hl).find(([, v]) => v === 'write');
      if (w) {
        const el = this.body.querySelectorAll<HTMLElement>('.cell')[stack ? cells.length - 1 - Number(w[0]) : Number(w[0])];
        flash(el, 'push');
      }
    }
    this.prevTotal = total;
  }
}
