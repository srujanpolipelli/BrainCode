import type { LiveState, LiveVisual, VizState } from '../../core/types';
import { esc, formatNote } from '../../core/format';
import { ArrayView } from './arrayView';
import { ListView } from './listView';
import { MapView } from './mapView';
import { SeqView } from './seqView';
import { TreeView } from './treeView';
import type { View } from './types';

interface Slot {
  wrap: HTMLElement;
  title: HTMLElement;
  view: View;
}

function makeView(v: LiveVisual): View {
  const s = v.state;
  switch (s.kind) {
    case 'array': return new ArrayView(s, false);
    case 'list': return new ListView(s);
    case 'tree': return new TreeView(s);
    case 'seq': return new SeqView(s);
    case 'map': return new MapView(s);
  }
}

/** Picture for the user's own program: arrays, linked lists, trees, collections and maps found in the code, or variable cards. */
export class LiveView implements View {
  el = document.createElement('div');
  private holder = document.createElement('div');
  private note = document.createElement('p');
  private cards = document.createElement('div');
  private slots = new Map<string, Slot>();
  private prevVars = new Map<string, string>();

  constructor() {
    this.el.className = 'live-view';
    this.holder.className = 'visuals';
    this.note.className = 'live-note';
    this.cards.className = 'var-cards';
    this.el.append(this.holder, this.note, this.cards);
  }

  relayout(): void {
    for (const s of this.slots.values()) s.view.relayout();
  }

  render(state: VizState, animate = true): void {
    if (state.kind !== 'live') return;
    const ids = new Set(state.visuals.map((v) => v.id));
    for (const [id, slot] of this.slots) {
      if (!ids.has(id)) {
        slot.wrap.remove();
        this.slots.delete(id);
      }
    }
    state.visuals.forEach((v, i) => {
      let slot = this.slots.get(v.id);
      if (!slot) {
        const wrap = document.createElement('section');
        wrap.className = 'visual';
        const title = document.createElement('h3');
        title.className = 'vtitle';
        const view = makeView(v);
        wrap.append(title, view.el);
        slot = { wrap, title, view };
        this.slots.set(v.id, slot);
      }
      // keep the on-screen order the same as the order the scene gave
      if (this.holder.children[i] !== slot.wrap) this.holder.insertBefore(slot.wrap, this.holder.children[i] ?? null);
      slot.title.textContent = v.title;
      slot.view.render(v.state, animate);
    });
    this.holder.hidden = state.visuals.length === 0;
    this.holder.classList.toggle('multi', state.visuals.length > 1);
    this.note.hidden = !state.message;
    this.note.innerHTML = state.message ? formatNote(state.message) : '';
    if (state.visuals.length === 0) this.renderCards(state);
    else this.cards.hidden = true;
  }

  private renderCards(state: LiveState): void {
    this.cards.hidden = false;
    if (state.vars.length === 0) {
      this.cards.innerHTML = '<p class="live-empty">Variables will appear here as your program creates them.</p>';
      this.prevVars.clear();
      return;
    }
    this.cards.innerHTML = state.vars
      .map(([name, value]) => {
        const changed = this.prevVars.has(name) ? this.prevVars.get(name) !== value : true;
        return `<div class="vcard${changed ? ' changed' : ''}"><span class="vname">${esc(name)}</span><span class="vval">${esc(value)}</span></div>`;
      })
      .join('');
    this.prevVars = new Map(state.vars);
  }
}
