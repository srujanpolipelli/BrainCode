import type { MapState, VizState } from '../../core/types';
import { esc } from '../../core/format';
import type { View } from './types';

/** A HashMap, TreeMap or HashSet. A hash table is drawn as its buckets, because that is why the order looks "random". */
export class MapView implements View {
  el = document.createElement('div');
  private body = document.createElement('div');
  private footer = document.createElement('div');
  private last: MapState;

  constructor(initial: MapState) {
    this.last = initial;
    this.el.className = 'map-view';
    this.body.className = 'map-body';
    this.footer.className = 'ds-footer';
    this.el.append(this.body, this.footer);
  }

  relayout(): void {
    this.render(this.last);
  }

  render(state: VizState): void {
    if (state.kind !== 'map') return;
    this.last = state;
    const { entries, isSet, hl, mode, size, cap } = state;
    const chip = (i: number): string => {
      const e = entries[i];
      const text = isSet ? esc(e.key) : `${esc(e.key)} <i>→</i> ${esc(e.value)}`;
      return `<span class="map-chip${hl === i ? ' hl' : ''}">${text}</span>`;
    };
    if (size === 0) this.body.innerHTML = '<div class="seq-empty">empty</div>';
    else if (mode === 'hash') {
      const groups = new Map<number, number[]>();
      entries.forEach((e, i) => groups.set(e.bucket, [...(groups.get(e.bucket) ?? []), i]));
      const rows = [...groups.entries()].sort((a, b) => a[0] - b[0]);
      this.body.innerHTML =
        '<div class="map-head"><span>bucket</span><span>entries (a chain if several keys share a bucket)</span></div>' +
        rows.map(([b, idxs]) => `<div class="map-row"><span class="map-b">${b}</span><span class="map-chain">${idxs.map(chip).join('<span class="map-link">→</span>')}</span></div>`).join('');
    } else {
      this.body.innerHTML =
        `<div class="map-head"><span>#</span><span>${mode === 'tree' ? 'sorted by key' : 'in insertion order'}</span></div>` +
        entries.map((_, i) => `<div class="map-row"><span class="map-b">${i}</span><span class="map-chain">${chip(i)}</span></div>`).join('');
    }
    const extra = size > entries.length ? ` (showing the first ${entries.length})` : '';
    this.footer.innerHTML =
      `<b>size = ${size}</b>${extra}` + (mode === 'hash' ? ` &nbsp;|&nbsp; table has ${cap} buckets` : '');
  }
}
