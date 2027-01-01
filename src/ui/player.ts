/** Plays through a list of steps with a timer. Uses setTimeout, not requestAnimationFrame, so it is idle between steps. */
export class Player {
  idx = 0;
  length = 0;
  speed = 1;
  playing = false;
  private timer: number | undefined;

  constructor(
    private onStep: (idx: number) => void,
    private onState: () => void,
  ) {}

  /** Time between steps in milliseconds. */
  get delay(): number {
    return 1200 / this.speed;
  }

  load(length: number): void {
    this.pause();
    this.length = length;
    this.idx = 0;
    this.onStep(0);
  }

  go(i: number): void {
    const next = Math.max(0, Math.min(this.length - 1, i));
    const changed = next !== this.idx;
    this.idx = next;
    if (changed) this.onStep(this.idx);
    if (this.playing && this.idx >= this.length - 1) this.pause();
  }

  next(): void {
    this.pause();
    this.go(this.idx + 1);
  }

  prev(): void {
    this.pause();
    this.go(this.idx - 1);
  }

  first(): void {
    this.pause();
    this.go(0);
  }

  last(): void {
    this.pause();
    this.go(this.length - 1);
  }

  scrub(i: number): void {
    this.pause();
    this.go(i);
  }

  toggle(): void {
    if (this.playing) this.pause();
    else this.play();
  }

  play(): void {
    if (this.length === 0) return;
    if (this.idx >= this.length - 1) {
      this.idx = 0;
      this.onStep(0);
    }
    this.playing = true;
    this.onState();
    this.schedule();
  }

  pause(): void {
    window.clearTimeout(this.timer);
    if (this.playing) {
      this.playing = false;
      this.onState();
    }
  }

  setSpeed(s: number): void {
    this.speed = s;
    if (this.playing) this.schedule();
    this.onState();
  }

  private schedule(): void {
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => {
      if (!this.playing) return;
      this.idx += 1;
      this.onStep(this.idx);
      if (this.idx >= this.length - 1) this.pause();
      else this.schedule();
    }, this.delay);
  }
}
