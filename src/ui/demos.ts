import { bubbleSort } from '../algos/bubbleSort';
import { formatNote } from '../core/format';
import type { ArrayState, Step } from '../core/types';
import { CodePanel } from './codePanel';
import { motion } from './motion';
import { ArrayView } from './views/arrayView';

/** A small, self-playing bubble sort for the home page. It stops when the tab is hidden or animations are off. */
export class HeroDemo {
  private steps: Step[];
  private idx = 6;
  private timer: number | undefined;
  private view: ArrayView;
  private note: HTMLElement;
  private meta: HTMLElement;
  private onVisibility = (): void => (document.hidden ? this.pause() : this.play());

  constructor(host: HTMLElement) {
    this.steps = bubbleSort.build({ values: [6, 3, 8, 2, 9, 1] }).steps;
    host.innerHTML = `
      <div class="demo-chrome" aria-hidden="true"><i></i><i></i><i></i><span>BubbleSort.java</span></div>
      <div class="demo-stage"></div>
      <p class="demo-note" aria-live="off"></p>
      <div class="demo-meta"><span class="demo-count"></span><a href="#bubble-sort">Open this lesson →</a></div>`;
    const stage = host.querySelector<HTMLElement>('.demo-stage')!;
    this.note = host.querySelector<HTMLElement>('.demo-note')!;
    this.meta = host.querySelector<HTMLElement>('.demo-count')!;
    this.view = new ArrayView(this.steps[0].state as ArrayState, false);
    stage.append(this.view.el);
    this.show();
    document.addEventListener('visibilitychange', this.onVisibility);
    this.play();
  }

  private show(): void {
    const s = this.steps[this.idx];
    this.view.render(s.state, true);
    this.note.innerHTML = formatNote(s.note);
    this.meta.textContent = `Step ${this.idx + 1} of ${this.steps.length}`;
  }

  private play(): void {
    if (this.timer !== undefined || document.hidden) return;
    this.timer = window.setInterval(() => {
      if (!motion.on) return;
      this.idx = (this.idx + 1) % this.steps.length;
      this.show();
    }, 1300);
  }

  private pause(): void {
    window.clearInterval(this.timer);
    this.timer = undefined;
  }

  destroy(): void {
    this.pause();
    document.removeEventListener('visibilitychange', this.onVisibility);
  }
}

/** A tiny lesson inside the "How to use" page: the real picture, sentence and code line, with Next and Back. */
export class MiniLesson {
  private steps: Step[];
  private idx = 0;
  private view: ArrayView;
  private code: CodePanel;
  private note: HTMLElement;
  private count: HTMLElement;
  private back: HTMLButtonElement;
  private next: HTMLButtonElement;

  constructor(host: HTMLElement) {
    const built = bubbleSort.build({ values: [5, 2, 4, 1] });
    this.steps = built.steps;
    host.innerHTML = `
      <div class="pg-left">
        <div class="pg-stage"></div>
        <p class="pg-note" aria-live="polite"></p>
        <div class="pg-buttons">
          <button type="button" class="btn" data-a="restart">Restart</button>
          <button type="button" class="btn" data-a="back">Back</button>
          <button type="button" class="btn primary" data-a="next">Next step</button>
          <span class="pg-count"></span>
        </div>
      </div>
      <div class="pg-code"></div>`;
    const stage = host.querySelector<HTMLElement>('.pg-stage')!;
    this.note = host.querySelector<HTMLElement>('.pg-note')!;
    this.count = host.querySelector<HTMLElement>('.pg-count')!;
    this.back = host.querySelector<HTMLButtonElement>('[data-a="back"]')!;
    this.next = host.querySelector<HTMLButtonElement>('[data-a="next"]')!;
    this.view = new ArrayView(this.steps[0].state as ArrayState, false);
    stage.append(this.view.el);
    this.code = new CodePanel(host.querySelector<HTMLElement>('.pg-code')!);
    this.code.setCode(built.code);
    host.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-a]');
      if (!b) return;
      if (b.dataset.a === 'next') this.go(this.idx + 1);
      else if (b.dataset.a === 'back') this.go(this.idx - 1);
      else this.go(0);
    });
    this.go(0);
  }

  private go(i: number): void {
    this.idx = Math.max(0, Math.min(this.steps.length - 1, i));
    const s = this.steps[this.idx];
    this.view.render(s.state, true);
    this.code.setLine(s.line);
    this.note.innerHTML = formatNote(s.note);
    this.count.textContent = `Step ${this.idx + 1} of ${this.steps.length}`;
    this.back.disabled = this.idx === 0;
    this.next.disabled = this.idx === this.steps.length - 1;
  }
}
