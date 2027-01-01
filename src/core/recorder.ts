import type { ArrayState, Item, Mark, Step, VizState } from './types';

export const v = (name: string, value: unknown): [string, string] => [name, String(value)];

/** Collects steps. Algorithms mutate the recorder's live state, then call step() to snapshot it. */
export abstract class Recorder<S extends VizState> {
  steps: Step[] = [];
  /** Active method calls, outermost first. */
  frames: string[] = [];
  out: string[] = [];

  protected abstract state(): S;

  step(line: number, note: string, vars: [string, string][] = [], error = false): void {
    this.steps.push({
      line,
      note,
      vars: vars.map(([a, b]) => [a, b] as [string, string]),
      state: this.state(),
      stack: [...this.frames],
      out: [...this.out],
      error,
    });
  }
}

export class ArrayRec extends Recorder<ArrayState> {
  items: Item[];
  /** Marks that stay until changed (sorted, dim). */
  persist: Record<number, Mark> = {};
  /** Marks that only apply to the next step(s). */
  trans: Record<number, Mark> = {};
  ptr: Record<string, number> = {};
  range: [number, number] | null = null;
  lifted: number | null = null;
  aux: ArrayState['aux'] = undefined;

  constructor(values: number[]) {
    super();
    this.items = values.map((val, id) => ({ id, v: val }));
  }

  get n(): number {
    return this.items.length;
  }

  a(i: number): number {
    return this.items[i].v;
  }

  swap(i: number, j: number): void {
    [this.items[i], this.items[j]] = [this.items[j], this.items[i]];
  }

  mark(i: number, m: Mark): void {
    this.trans[i] = m;
  }

  clear(): void {
    this.trans = {};
  }

  point(label: string, index: number | null): void {
    if (index === null || index < 0 || index >= this.n) delete this.ptr[label];
    else this.ptr[label] = index;
  }

  sortedAll(): void {
    this.persist = {};
    for (let i = 0; i < this.n; i++) this.persist[i] = 'sorted';
    this.trans = {};
    this.ptr = {};
    this.range = null;
    this.lifted = null;
    this.aux = undefined;
  }

  printArray(line: number, note: string): void {
    this.out.push(`[${this.items.map((it) => it.v).join(', ')}]`);
    this.step(line, note);
  }

  protected state(): ArrayState {
    const marks: Record<number, Mark> = {};
    if (this.range) {
      for (let i = this.range[0]; i <= this.range[1]; i++) marks[i] = 'range';
    }
    Object.assign(marks, this.persist, this.trans);
    if (this.lifted !== null) {
      const idx = this.items.findIndex((it) => it.id === this.lifted);
      if (idx >= 0) marks[idx] = 'lift';
    }
    return {
      kind: 'array',
      items: this.items.map((it) => ({ ...it })),
      marks,
      pointers: Object.entries(this.ptr).map(([label, index]) => ({ label, index })),
      aux: this.aux ? { ...this.aux, cells: [...this.aux.cells] } : undefined,
    };
  }
}

/**
 * Shows the classic three-line swap through a helper variable.
 * ni / nj are how the indexes are written in the Java code (for example "j" and "j + 1").
 */
export function swapWithTemp(
  r: ArrayRec,
  lines: [number, number, number],
  i: number,
  j: number,
  ni: string,
  nj: string,
  extra: [string, string][] = [],
  keep: [number, Mark][] = [],
): void {
  const a = r.a(i);
  const b = r.a(j);
  r.clear();
  for (const [idx, m] of keep) r.mark(idx, m);
  r.mark(i, 'swap');
  r.mark(j, 'swap');
  const same = i === j;
  r.step(
    lines[0],
    same
      ? `Save \`arr[${ni}]\` (${a}) in \`temp\`. Both indexes point at the same place, so nothing will really move.`
      : `Start a swap. Save \`arr[${ni}]\` (${a}) in the helper variable \`temp\` so the value is not lost.`,
    [...extra, v('temp', a)],
  );
  r.step(
    lines[1],
    same
      ? `Copy \`arr[${nj}]\` into \`arr[${ni}]\`. It is the same slot, so the value stays ${a}.`
      : `Copy \`arr[${nj}]\` (${b}) into \`arr[${ni}]\`. Now both places hold ${b}.`,
    [...extra, v('temp', a)],
  );
  r.swap(i, j);
  r.step(
    lines[2],
    same
      ? `Write \`temp\` (${a}) back. Nothing changed.`
      : `Put \`temp\` (${a}) into \`arr[${nj}]\`. The two values have swapped places.`,
    [...extra, v('temp', a)],
  );
}
