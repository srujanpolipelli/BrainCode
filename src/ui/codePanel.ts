import { highlightJava } from '../core/format';
import { motion } from './motion';

const LINE_H = 24;

/** Shows Java source with one moving highlight bar that follows the current step. */
export class CodePanel {
  private lines = document.createElement('div');
  private cursor = document.createElement('div');
  private rows: HTMLElement[] = [];
  private current = -1;

  constructor(private scroller: HTMLElement) {
    this.scroller.classList.add('code-scroll');
    this.lines.className = 'code-lines';
    this.cursor.className = 'code-cursor';
    this.lines.append(this.cursor);
    this.scroller.replaceChildren(this.lines);
  }

  setCode(code: string): void {
    const src = code.replace(/\s+$/, '').split('\n');
    this.rows.forEach((r) => r.remove());
    this.rows = src.map((text, i) => {
      const row = document.createElement('div');
      row.className = 'code-line';
      row.innerHTML = `<span class="ln">${i + 1}</span><span class="src">${highlightJava(text) || ' '}</span>`;
      this.lines.append(row);
      return row;
    });
    this.lines.style.height = src.length * LINE_H + 'px';
    this.current = -1;
    this.scroller.scrollTop = 0;
  }

  setLine(i: number): void {
    if (this.rows[this.current]) this.rows[this.current].classList.remove('active');
    this.current = i;
    const row = this.rows[i];
    if (!row) return;
    row.classList.add('active');
    this.cursor.style.transform = `translateY(${i * LINE_H}px)`;
    const top = i * LINE_H;
    const view = this.scroller.clientHeight;
    const s = this.scroller.scrollTop;
    if (top < s + LINE_H * 2 || top + LINE_H > s + view - LINE_H * 2) {
      const target = Math.max(0, top - view / 2 + LINE_H / 2);
      this.scroller.scrollTo({ top: target, behavior: motion.on ? 'smooth' : 'auto' });
    }
  }
}
