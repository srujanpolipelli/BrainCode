import { describe, expect, it } from 'vitest';
import { ALGORITHMS, findAlgorithm } from '../src/algos';
import { parseInput, parseOps } from '../src/core/parse';
import type { ArrayState, ListState, ParsedInput, QueueState, StackState, Step } from '../src/core/types';

const SORTS = ['bubble-sort', 'selection-sort', 'insertion-sort', 'merge-sort', 'quick-sort'];

function rnd(n: number): number[] {
  return Array.from({ length: n }, () => 1 + Math.floor(Math.random() * 30));
}

function checkSteps(steps: Step[], code: string) {
  const lines = code.split('\n').length;
  expect(steps.length).toBeGreaterThan(1);
  for (const s of steps) {
    expect(Number.isInteger(s.line)).toBe(true);
    expect(s.line).toBeGreaterThanOrEqual(0);
    expect(s.line).toBeLessThan(lines);
    expect(s.note.length).toBeGreaterThan(0);
  }
}

describe('sorting algorithms', () => {
  for (const id of SORTS) {
    it(`${id} sorts random arrays and keeps every value`, () => {
      const algo = findAlgorithm(id)!;
      for (let t = 0; t < 40; t++) {
        const values = rnd(2 + Math.floor(Math.random() * 11));
        const { code, steps } = algo.build({ values });
        checkSteps(steps, code);
        const last = steps[steps.length - 1].state as ArrayState;
        expect(last.items.map((i) => i.v)).toEqual([...values].sort((a, b) => a - b));
        expect(steps[steps.length - 1].out.at(-1)).toBe(`[${[...values].sort((a, b) => a - b).join(', ')}]`);
        // Every intermediate state is a permutation (merge sort may duplicate while writing back).
        if (id !== 'merge-sort') {
          for (const s of steps) {
            expect((s.state as ArrayState).items.map((i) => i.v).sort((a, b) => a - b)).toEqual([...values].sort((a, b) => a - b));
          }
        }
      }
    });
    it(`${id} handles duplicates and already-sorted input`, () => {
      const algo = findAlgorithm(id)!;
      for (const values of [[5, 5, 5], [1, 2, 3, 4], [4, 3, 2, 1], [2, 1], [7, 7, 1, 7]]) {
        const { steps } = algo.build({ values });
        expect((steps.at(-1)!.state as ArrayState).items.map((i) => i.v)).toEqual([...values].sort((a, b) => a - b));
      }
    });
  }
});

describe('searching', () => {
  it('linear search returns the first index or -1', () => {
    const algo = findAlgorithm('linear-search')!;
    for (let t = 0; t < 40; t++) {
      const values = rnd(2 + Math.floor(Math.random() * 10));
      const target = 1 + Math.floor(Math.random() * 30);
      const { steps, code } = algo.build({ values, target });
      checkSteps(steps, code);
      expect(steps.at(-1)!.out.at(-1)).toBe(String(values.indexOf(target)));
    }
  });
  it('binary search finds a valid index of a sorted copy', () => {
    const algo = findAlgorithm('binary-search')!;
    for (let t = 0; t < 60; t++) {
      const values = rnd(2 + Math.floor(Math.random() * 10));
      const sorted = [...values].sort((a, b) => a - b);
      const target = 1 + Math.floor(Math.random() * 30);
      const { steps, code } = algo.build({ values, target });
      checkSteps(steps, code);
      const out = Number(steps.at(-1)!.out.at(-1));
      if (sorted.includes(target)) expect(sorted[out]).toBe(target);
      else expect(out).toBe(-1);
    }
  });
});

function ops(algoId: string, text: string): ParsedInput {
  const algo = findAlgorithm(algoId)!;
  if (algo.input.kind !== 'ops') throw new Error('not ops');
  const r = parseOps(text, algo.input.ops);
  if (!r.ok) throw new Error(r.error);
  return { values: [], ops: r.ops };
}

describe('stack', () => {
  it('matches a reference LIFO model', () => {
    const { steps, code } = findAlgorithm('stack')!.build(ops('stack', 'push 1, push 2, push 3, pop, peek, push 4, pop, pop, pop'));
    checkSteps(steps, code);
    expect(steps.at(-1)!.out).toEqual(['3', '2', '4', '2', '1']);
    const s = steps.at(-1)!.state as StackState;
    expect(s.top).toBe(-1);
  });
  it('reports overflow and underflow as a stopped program', () => {
    const over = findAlgorithm('stack')!.build(ops('stack', 'push 1, push 2, push 3, push 4, push 5, push 6, push 7, push 8, push 9, pop'));
    expect(over.steps.at(-1)!.error).toBe(true);
    const under = findAlgorithm('stack')!.build(ops('stack', 'pop'));
    expect(under.steps.at(-1)!.error).toBe(true);
    checkSteps(under.steps, under.code);
  });
});

describe('queue', () => {
  it('matches a reference FIFO model including wrap-around', () => {
    const text = 'enqueue 1, enqueue 2, enqueue 3, enqueue 4, enqueue 5, enqueue 6, dequeue, dequeue, enqueue 7, enqueue 8, dequeue, peek';
    const { steps, code } = findAlgorithm('queue')!.build(ops('queue', text));
    checkSteps(steps, code);
    expect(steps.at(-1)!.out).toEqual(['1', '2', '3', '4']);
    const q = steps.at(-1)!.state as QueueState;
    expect(q.size).toBe(5);
    expect(q.rear).toBe(1); // wrapped
  });
  it('stops on full and empty', () => {
    const full = findAlgorithm('queue')!.build(ops('queue', 'enqueue 1, enqueue 2, enqueue 3, enqueue 4, enqueue 5, enqueue 6, enqueue 7'));
    expect(full.steps.at(-1)!.error).toBe(true);
    const empty = findAlgorithm('queue')!.build(ops('queue', 'dequeue'));
    expect(empty.steps.at(-1)!.error).toBe(true);
  });
});

function listValues(s: ListState): number[] {
  const byId = new Map(s.nodes.map((n) => [n.id, n]));
  const out: number[] = [];
  let cur = s.head;
  while (cur !== null) {
    const n = byId.get(cur)!;
    out.push(n.v);
    cur = n.next;
  }
  return out;
}

describe('linked list', () => {
  it('matches a reference array model', () => {
    for (let t = 0; t < 50; t++) {
      const model: number[] = [];
      const parts: string[] = [];
      const printed: string[] = [];
      for (let k = 0; k < 12; k++) {
        const x = 1 + Math.floor(Math.random() * 6);
        const pick = Math.floor(Math.random() * 4);
        if (pick === 0) {
          parts.push(`addFirst ${x}`);
          model.unshift(x);
        } else if (pick === 1) {
          parts.push(`addLast ${x}`);
          model.push(x);
        } else if (pick === 2) {
          parts.push(`remove ${x}`);
          const i = model.indexOf(x);
          if (i >= 0) model.splice(i, 1);
        } else {
          parts.push(`contains ${x}`);
          printed.push(String(model.includes(x)));
        }
      }
      const { steps, code } = findAlgorithm('linked-list')!.build(ops('linked-list', parts.join(', ')));
      checkSteps(steps, code);
      expect(listValues(steps.at(-1)!.state as ListState)).toEqual(model);
      expect(steps.at(-1)!.out).toEqual(printed);
      // After the program finishes there must be no orphan nodes.
      expect((steps.at(-1)!.state as ListState).nodes.length).toBe(model.length);
    }
  });
});

describe('input parsing', () => {
  it('rejects bad input with a readable message', () => {
    const spec = findAlgorithm('bubble-sort')!.input;
    expect(parseInput(spec, '5', '').ok).toBe(false);
    expect(parseInput(spec, '5, x, 3', '').ok).toBe(false);
    expect(parseInput(spec, '5, 300', '').ok).toBe(false);
    expect(parseInput(spec, '1,2,3,4,5,6,7,8,9,10,11,12,13', '').ok).toBe(false);
    expect(parseInput(spec, '5, 3, 8', '').ok).toBe(true);
    const st = findAlgorithm('stack')!.input;
    expect(parseInput(st, 'push', '').ok).toBe(false);
    expect(parseInput(st, 'pop 3', '').ok).toBe(false);
    expect(parseInput(st, 'jump 3', '').ok).toBe(false);
    expect(parseInput(st, 'PUSH 3, Pop', '').ok).toBe(true);
  });
  it('every algorithm builds from its default input', () => {
    for (const a of ALGORITHMS) {
      const target = a.input.kind === 'search' ? String(a.input.defaultTarget) : '';
      const r = parseInput(a.input, a.input.defaultText, target);
      expect(r.ok, a.id).toBe(true);
      if (r.ok) {
        const b = a.build(r.value);
        checkSteps(b.steps, b.code);
      }
    }
  });
});
