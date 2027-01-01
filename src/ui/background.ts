import { esc } from '../core/format';

/** Floating code symbols: text, left (%), top (px), size (px), tilt (deg), seconds per float, delay (s). */
const GLYPHS: [string, number, number, number, number, number, number][] = [
  ['{ }', 3, 130, 40, -10, 17, -2],
  ['< >', 93, 210, 34, 8, 19, -7],
  ['[ ]', 7, 470, 30, 6, 15, -4],
  ['=>', 91, 520, 32, -6, 18, -9],
  ['0 1', 4, 860, 26, -4, 21, -12],
  [';', 95, 900, 44, 10, 16, -5],
  ['( )', 8, 1300, 34, 5, 20, -8],
  ['&&', 90, 1380, 28, -8, 17, -3],
];

/** Glowing nodes like the dots of the logo: left (%), top (px), colour, seconds per pulse, delay (s). */
const NODES: [number, number, string, number, number][] = [
  [12, 330, '#22d3ee', 5, 0],
  [88, 120, '#f472b6', 6, -2],
  [48, 620, '#22d3ee', 7, -4],
  [80, 760, '#f472b6', 5.5, -1],
  [20, 1000, '#22d3ee', 6.5, -3],
  [94, 1120, '#a78bfa', 5, -2.5],
];

export interface Background {
  /** Calm = no floating symbols or glowing nodes. Used on the lesson and Run Java pages so the pictures stay the star. */
  setCalm(calm: boolean): void;
}

/** One background behind the whole site: soft colour glows, a circuit pattern, dots, and a few slow decorations. */
export function mountBackground(parent: HTMLElement): Background {
  const el = document.createElement('div');
  el.className = 'site-bg';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = `
    <div class="bg-mesh"></div>
    <div class="bg-mesh low"></div>
    <div class="bg-dots"></div>
    <div class="bg-circuit"></div>
    ${GLYPHS.map(([t, l, top, s, r, d, delay]) => `<span class="bg-glyph" style="left:${l}%;top:${top}px;--s:${s}px;--r:${r}deg;--d:${d}s;--delay:${delay}s">${esc(t)}</span>`).join('')}
    ${NODES.map(([l, top, c, d, delay]) => `<i class="bg-node" style="left:${l}%;top:${top}px;--c:${c};--d:${d}s;--delay:${delay}s"></i>`).join('')}`;
  parent.prepend(el);
  return {
    setCalm(calm: boolean): void {
      el.classList.toggle('calm', calm);
    },
  };
}
