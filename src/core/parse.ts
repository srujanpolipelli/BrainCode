import type { InputSpec, Op, OpSpec, ParsedInput } from './types';

export const MIN_VALUE = 1;
export const MAX_VALUE = 99;
export const MAX_ARRAY = 12;
export const MIN_ARRAY = 2;
export const MAX_OPS = 20;

export type Parsed = { ok: true; value: ParsedInput } | { ok: false; error: string };

function parseInt1(text: string): number | null {
  if (!/^-?\d+$/.test(text)) return null;
  return Number(text);
}

export function parseNumbers(text: string): { ok: true; values: number[] } | { ok: false; error: string } {
  const parts = text.split(/[\s,;]+/).filter(Boolean);
  if (parts.length < MIN_ARRAY) return { ok: false, error: `Enter at least ${MIN_ARRAY} numbers, separated by commas.` };
  if (parts.length > MAX_ARRAY) return { ok: false, error: `Please use at most ${MAX_ARRAY} numbers so everything fits on screen.` };
  const values: number[] = [];
  for (const p of parts) {
    const n = parseInt1(p);
    if (n === null) return { ok: false, error: `"${p}" is not a whole number.` };
    if (n < MIN_VALUE || n > MAX_VALUE) return { ok: false, error: `Use numbers from ${MIN_VALUE} to ${MAX_VALUE} (got ${n}).` };
    values.push(n);
  }
  return { ok: true, values };
}

export function parseTarget(text: string): { ok: true; value: number } | { ok: false; error: string } {
  const n = parseInt1(text.trim());
  if (n === null) return { ok: false, error: 'The number to search for must be a whole number.' };
  if (n < MIN_VALUE || n > MAX_VALUE) return { ok: false, error: `The search number must be from ${MIN_VALUE} to ${MAX_VALUE}.` };
  return { ok: true, value: n };
}

export function parseOps(text: string, specs: OpSpec[]): { ok: true; ops: Op[] } | { ok: false; error: string } {
  const chunks = text.split(/[,;\n]+/).map((s) => s.trim()).filter(Boolean);
  if (chunks.length === 0) return { ok: false, error: 'Add at least one operation.' };
  if (chunks.length > MAX_OPS) return { ok: false, error: `Please use at most ${MAX_OPS} operations.` };
  const names = specs.map((s) => s.name).join(', ');
  const ops: Op[] = [];
  for (const chunk of chunks) {
    const [rawName, rawArg, ...rest] = chunk.split(/\s+/);
    const spec = specs.find((s) => s.name.toLowerCase() === rawName.toLowerCase());
    if (!spec) return { ok: false, error: `Unknown operation "${rawName}". Try: ${names}.` };
    if (rest.length > 0) return { ok: false, error: `"${chunk}" has too many parts. Example: ${spec.hint}.` };
    if (spec.arg) {
      if (rawArg === undefined) return { ok: false, error: `"${spec.name}" needs a number, for example: ${spec.hint}.` };
      const n = parseInt1(rawArg);
      if (n === null || n < MIN_VALUE || n > MAX_VALUE) return { ok: false, error: `Use a whole number from ${MIN_VALUE} to ${MAX_VALUE} after "${spec.name}".` };
      ops.push({ name: spec.name, arg: n });
    } else {
      if (rawArg !== undefined) return { ok: false, error: `"${spec.name}" does not take a number.` };
      ops.push({ name: spec.name });
    }
  }
  return { ok: true, ops };
}

export function parseInput(spec: InputSpec, text: string, targetText: string): Parsed {
  if (spec.kind === 'ops') {
    const r = parseOps(text, spec.ops);
    return r.ok ? { ok: true, value: { values: [], ops: r.ops } } : r;
  }
  const nums = parseNumbers(text);
  if (!nums.ok) return nums;
  if (spec.kind === 'search') {
    const t = parseTarget(targetText);
    if (!t.ok) return t;
    return { ok: true, value: { values: nums.values, target: t.value } };
  }
  return { ok: true, value: { values: nums.values } };
}

export function randomNumbers(count = 7): string {
  const set = new Set<number>();
  while (set.size < count) set.add(1 + Math.floor(Math.random() * 60));
  return [...set].join(', ');
}
