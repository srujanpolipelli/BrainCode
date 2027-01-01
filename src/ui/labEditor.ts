import { highlightJava } from '../core/format';

const MAX_CHARS = 8000;

/**
 * A small code editor: a transparent textarea on top of a highlighted copy of the same text.
 * No library, so it stays light. Tab inserts spaces, Enter keeps the indentation, Ctrl+Enter runs.
 */
export class LabEditor {
  el = document.createElement('div');
  private gutter = document.createElement('div');
  private gutterInner = document.createElement('div');
  private hl = document.createElement('div');
  private ta = document.createElement('textarea');
  private errLine: number | null = null;
  private tabFree = false;

  constructor(
    initial: string,
    private onRun: () => void,
    private onChange: () => void,
  ) {
    this.el.className = 'editor';
    this.gutter.className = 'ed-gutter';
    this.gutter.setAttribute('aria-hidden', 'true');
    this.gutter.append(this.gutterInner);
    const wrap = document.createElement('div');
    wrap.className = 'ed-wrap';
    this.hl.className = 'ed-hl';
    this.hl.setAttribute('aria-hidden', 'true');
    this.ta.className = 'ed-ta';
    this.ta.spellcheck = false;
    this.ta.wrap = 'off';
    this.ta.maxLength = MAX_CHARS;
    this.ta.setAttribute('aria-label', 'Java code editor. Press Control and Enter to run. Press Escape and then Tab to leave the editor.');
    this.ta.autocapitalize = 'off';
    this.ta.setAttribute('autocomplete', 'off');
    wrap.append(this.hl, this.ta);
    this.el.append(this.gutter, wrap);
    this.value = initial;

    this.ta.addEventListener('input', () => {
      this.errLine = null;
      this.paint();
      this.onChange();
    });
    this.ta.addEventListener('scroll', () => this.syncScroll());
    this.ta.addEventListener('blur', () => (this.tabFree = false));
    this.ta.addEventListener('keydown', (e) => this.onKey(e));
  }

  get value(): string {
    return this.ta.value;
  }

  set value(text: string) {
    this.ta.value = text;
    this.ta.setSelectionRange(0, 0);
    this.ta.scrollTop = 0;
    this.ta.scrollLeft = 0;
    this.errLine = null;
    this.paint();
  }

  focus(): void {
    this.ta.focus({ preventScroll: true });
  }

  /** Highlights a line (0-based) as the place of an error, and scrolls to it. */
  markError(line: number | null): void {
    this.errLine = line;
    this.paint();
    if (line !== null) {
      const lineH = parseInt(getComputedStyle(this.ta).lineHeight) || 22;
      const top = Math.max(0, line * lineH - this.ta.clientHeight / 2);
      this.ta.scrollTop = top;
      this.syncScroll();
    }
  }

  private paint(): void {
    const lines = this.ta.value.split('\n');
    this.hl.innerHTML =
      lines
        .map((l, i) => `<div class="ed-line${i === this.errLine ? ' err' : ''}">${highlightJava(l) || ' '}</div>`)
        .join('') + '<div class="ed-line"> </div>';
    this.gutterInner.innerHTML = lines.map((_, i) => `<div class="${i === this.errLine ? 'err' : ''}">${i + 1}</div>`).join('') + '<div> </div>';
    this.syncScroll();
  }

  private syncScroll(): void {
    this.hl.style.transform = `translate(${-this.ta.scrollLeft}px, ${-this.ta.scrollTop}px)`;
    this.gutterInner.style.transform = `translateY(${-this.ta.scrollTop}px)`;
  }

  private onKey(e: KeyboardEvent): void {
    const ta = this.ta;
    if (e.key === 'Escape') {
      this.tabFree = true;
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      this.onRun();
      return;
    }
    if (e.key === 'Tab' && !this.tabFree) {
      e.preventDefault();
      this.replaceSelection('    ');
      return;
    }
    if (e.key !== 'Tab') this.tabFree = false;
    if (e.key === 'Enter' && !e.shiftKey) {
      const before = ta.value.slice(0, ta.selectionStart);
      const line = before.slice(before.lastIndexOf('\n') + 1);
      const indent = /^\s*/.exec(line)![0];
      const extra = /\{\s*$/.test(line) ? '    ' : '';
      e.preventDefault();
      this.replaceSelection('\n' + indent + extra);
    }
  }

  private replaceSelection(text: string): void {
    const ta = this.ta;
    if (ta.value.length - (ta.selectionEnd - ta.selectionStart) + text.length > MAX_CHARS) return;
    ta.setRangeText(text, ta.selectionStart, ta.selectionEnd, 'end');
    ta.dispatchEvent(new Event('input'));
  }
}
