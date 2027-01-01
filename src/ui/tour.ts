import { formatNote } from '../core/format';

export interface TourStep {
  /** CSS selector of the part of the page to point at, or null for a centred welcome card. */
  target: string | null;
  title: string;
  /** Plain text. `backticks` turn into code. */
  text: string;
  /** The step also moves on by itself when the user really does this (for example clicks Next). */
  wait?: { selector: string; event: string; hint: string };
  /**
   * On wide screens, park the card in the bottom-right corner so it never covers the picture, the sentence
   * or the controls the step is about.
   */
  corner?: boolean;
}

export interface TourOptions {
  steps: TourStep[];
  /** Label of the button on the last step. */
  finishLabel: string;
  onFinish: () => void;
}

const DONE_KEY = 'bc-tour-done';

export function tourDone(): boolean {
  try {
    return localStorage.getItem(DONE_KEY) === '1';
  } catch {
    return false;
  }
}

/** A small guided tour: dims the page, lights up one part at a time, and explains it. No library. */
export class Tour {
  private spot = document.createElement('div');
  private card = document.createElement('div');
  private i = 0;
  private active = false;
  private stopWait: (() => void) | null = null;
  private frame = 0;
  private lastFocus: Element | null = null;

  constructor(private opt: TourOptions) {
    this.spot.className = 'tour-spot';
    this.spot.setAttribute('aria-hidden', 'true');
    this.card.className = 'tour-card';
    this.card.setAttribute('role', 'dialog');
    this.card.setAttribute('aria-modal', 'false');
    this.card.setAttribute('aria-label', 'BrainCode guided tour');
    this.card.tabIndex = -1;
  }

  get running(): boolean {
    return this.active;
  }

  start(): void {
    if (this.active) return;
    this.active = true;
    this.lastFocus = document.activeElement;
    document.body.append(this.spot, this.card);
    document.addEventListener('keydown', this.onKey, true);
    window.addEventListener('resize', this.reposition);
    window.addEventListener('scroll', this.reposition, true);
    this.show(0, 1);
  }

  stop(): void {
    if (!this.active) return;
    this.active = false;
    this.clearWait();
    cancelAnimationFrame(this.frame);
    document.removeEventListener('keydown', this.onKey, true);
    window.removeEventListener('resize', this.reposition);
    window.removeEventListener('scroll', this.reposition, true);
    this.spot.remove();
    this.card.remove();
    try {
      localStorage.setItem(DONE_KEY, '1');
    } catch {
      /* ignore */
    }
    if (this.lastFocus instanceof HTMLElement) this.lastFocus.focus({ preventScroll: true });
  }

  private clearWait(): void {
    this.stopWait?.();
    this.stopWait = null;
  }

  private visible(sel: string): HTMLElement | null {
    const el = document.querySelector<HTMLElement>(sel);
    return el && el.getClientRects().length > 0 ? el : null;
  }

  private show(index: number, dir: 1 | -1): void {
    this.clearWait();
    let idx = index;
    const steps = this.opt.steps;
    while (idx >= 0 && idx < steps.length && steps[idx].target && !this.visible(steps[idx].target!)) idx += dir;
    if (idx < 0) idx = 0;
    if (idx >= steps.length) {
      this.finish();
      return;
    }
    this.i = idx;
    const step = steps[idx];
    const last = idx === steps.length - 1;
    const dots = steps.map((_, k) => `<i class="${k === idx ? 'on' : k < idx ? 'past' : ''}"></i>`).join('');
    this.card.innerHTML = `
      <div class="tour-dots" aria-hidden="true">${dots}</div>
      <p class="tour-count">Step ${idx + 1} of ${steps.length}</p>
      <h3>${formatNote(step.title)}</h3>
      <p class="tour-text">${formatNote(step.text)}</p>
      ${step.wait ? `<p class="tour-wait">${formatNote(step.wait.hint)}</p>` : ''}
      <div class="tour-actions">
        <button type="button" class="btn ghost" data-t="skip">${last ? 'Close' : 'Skip tour'}</button>
        <span class="tour-spacer"></span>
        ${idx > 0 ? '<button type="button" class="btn" data-t="back">Back</button>' : ''}
        <button type="button" class="btn primary" data-t="next">${last ? this.opt.finishLabel : idx === 0 ? 'Start' : 'Next'}</button>
      </div>`;
    this.card.querySelector('[data-t="skip"]')!.addEventListener('click', () => this.stop());
    this.card.querySelector('[data-t="back"]')?.addEventListener('click', () => this.show(this.i - 1, -1));
    this.card.querySelector('[data-t="next"]')!.addEventListener('click', () => this.next());

    if (step.wait) {
      const target = document.querySelector<HTMLElement>(step.wait.selector);
      if (target) {
        const handler = (): void => {
          this.clearWait();
          window.setTimeout(() => this.active && this.show(this.i + 1, 1), 650);
        };
        target.addEventListener(step.wait.event, handler, { once: true });
        this.stopWait = () => target.removeEventListener(step.wait!.event, handler);
      }
    }
    const el = step.target ? this.visible(step.target) : null;
    el?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    this.place();
    this.card.querySelector<HTMLElement>('[data-t="next"]')!.focus({ preventScroll: true });
  }

  private next(): void {
    if (this.i >= this.opt.steps.length - 1) this.finish();
    else this.show(this.i + 1, 1);
  }

  private finish(): void {
    this.stop();
    this.opt.onFinish();
  }

  private reposition = (): void => {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => this.active && this.place());
  };

  private onKey = (e: KeyboardEvent): void => {
    if (!this.active) return;
    const step = this.opt.steps[this.i];
    switch (e.key) {
      case 'Escape':
        e.preventDefault();
        e.stopImmediatePropagation();
        this.stop();
        break;
      case 'ArrowRight':
      case 'Enter': {
        // A button of the tour handles its own Enter key.
        if (e.key === 'Enter' && e.target instanceof HTMLElement && e.target.closest('.tour-card')) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        // While the tour waits for a click, the arrow key does that click for the user.
        const waitTarget = step.wait ? document.querySelector<HTMLElement>(step.wait.selector) : null;
        if (waitTarget && step.wait!.event === 'click') waitTarget.click();
        else this.next();
        break;
      }
      case 'ArrowLeft':
        e.preventDefault();
        e.stopImmediatePropagation();
        if (this.i > 0) this.show(this.i - 1, -1);
        break;
      default:
        break;
    }
  };

  /** Puts the light on the target and the card next to it, wherever there is room. */
  private place(): void {
    const step = this.opt.steps[this.i];
    const el = step.target ? this.visible(step.target) : null;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const pad = 8;
    const margin = 10;
    const cw = this.card.offsetWidth;
    const ch = this.card.offsetHeight;
    const clampX = (x: number): number => Math.max(margin, Math.min(vw - cw - margin, x));
    const clampY = (y: number): number => Math.max(margin, Math.min(vh - ch - margin, y));
    let left: number;
    let top: number;
    if (!el) {
      Object.assign(this.spot.style, { left: `${vw / 2}px`, top: `${vh / 2}px`, width: '0px', height: '0px' });
      left = (vw - cw) / 2;
      top = (vh - ch) / 2;
    } else {
      const r = el.getBoundingClientRect();
      Object.assign(this.spot.style, {
        left: `${r.left - pad}px`, top: `${r.top - pad}px`, width: `${r.width + pad * 2}px`, height: `${r.height + pad * 2}px`,
      });
      const below = r.bottom + pad + 14;
      const above = r.top - pad - 14 - ch;
      if (step.corner && vw >= 1181) {
        left = vw - cw - margin;
        top = vh - ch - margin;
      } else if (below + ch <= vh - margin) {
        top = below;
        left = clampX(r.left + r.width / 2 - cw / 2);
      } else if (above >= margin) {
        top = above;
        left = clampX(r.left + r.width / 2 - cw / 2);
      } else if (r.right + pad + 14 + cw <= vw - margin) {
        left = r.right + pad + 14;
        top = clampY(r.top);
      } else if (r.left - pad - 14 - cw >= margin) {
        left = r.left - pad - 14 - cw;
        top = clampY(r.top);
      } else {
        left = clampX((vw - cw) / 2);
        top = clampY(vh - ch - margin);
      }
    }
    this.card.style.left = `${left}px`;
    this.card.style.top = `${top}px`;
  }
}

/** The tour shown on a lesson page. */
export const LESSON_TOUR: TourStep[] = [
  {
    target: null,
    title: 'Welcome to BrainCode',
    text: 'This one-minute tour shows you how to read a lesson. Use the buttons, or the left and right arrow keys. Press Esc to close it any time.',
  },
  {
    target: '#nav',
    title: 'Pick a topic',
    text: 'Lessons are grouped on the left: searching, sorting and data structures. At the top, `Run my Java code` lets you paste your own program.',
  },
  {
    target: '#inputs',
    title: 'Use your own numbers',
    text: 'Change the numbers and press `Visualize`. For stacks, queues and lists you type operations such as `push 5`.',
  },
  {
    target: '#stage',
    title: 'The picture',
    text: 'Your data is drawn here. Yellow means a value is being looked at, red means it is being changed, and the small tags under the bars (like `i` and `j`) are index variables.',
  },
  {
    target: '.explain',
    title: 'One sentence per step',
    text: 'Every step is explained in plain English, using the real values of your example.',
    corner: true,
  },
  {
    target: '#b-next',
    title: 'Try it: press Next',
    text: 'Click `Next` (or press the right arrow key). Watch the picture, the sentence and the highlighted Java line change together.',
    wait: { selector: '#b-next', event: 'click', hint: 'Waiting for you to click Next.' },
    corner: true,
  },
  {
    target: '.controls',
    title: 'Play, pause and speed',
    text: '`Play` runs the steps by itself. Drag the slider to jump anywhere, pick a slower speed if you want more time, and press Space to play or pause.',
    corner: true,
  },
  {
    target: '.code-panel',
    title: 'The Java code',
    text: 'The highlighted line is the line that just ran. Follow it and the picture side by side to see why each thing happens.',
  },
  {
    target: '#vars',
    title: 'Variables',
    text: 'Every variable and its current value. A yellow value has just changed.',
  },
  {
    target: '[data-id="lab"]',
    title: 'Your turn',
    text: 'Open `Run my Java code`, pick an example or paste your own program, and press `Visualize`. That is all there is to it.',
  },
];
