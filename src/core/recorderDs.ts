import type { Flash, ListNodeState, ListState, Op, QueueState, StackState } from './types';
import { Recorder } from './recorder';

/** Builds the `main` method of a data-structure demo from the user's operations. */
export function dsMain(
  cls: string,
  varName: string,
  ops: Op[],
  printing: Set<string>,
): { header: string[]; mainLines: string[]; firstOpLine: number; endLine: number } {
  const header = ['public class Main {', '    public static void main(String[] args) {'];
  const mainLines = [`${cls} ${varName} = new ${cls}();`];
  for (const op of ops) {
    const call = `${varName}.${op.name}(${op.arg !== undefined ? op.arg : ''})`;
    mainLines.push(printing.has(op.name) ? `System.out.println(${call});` : `${call};`);
  }
  return { header, mainLines, firstOpLine: header.length + 1, endLine: header.length + mainLines.length };
}

export function composeDs(header: string[], mainLines: string[], classSrc: string): string {
  return [...header, ...mainLines.map((l) => '        ' + l), '    }', '}', '', classSrc, ''].join('\n');
}

export class StackRec extends Recorder<StackState> {
  data: (number | null)[];
  top = -1;
  flash: Flash = null;
  constructor(public capacity: number) {
    super();
    this.data = Array(capacity).fill(null);
  }
  protected state(): StackState {
    return { kind: 'stack', data: [...this.data], top: this.top, flash: this.flash };
  }
}

export class QueueRec extends Recorder<QueueState> {
  data: (number | null)[];
  front = 0;
  rear = -1;
  size = 0;
  flash: Flash = null;
  constructor(public capacity: number) {
    super();
    this.data = Array(capacity).fill(null);
  }
  protected state(): QueueState {
    return {
      kind: 'queue',
      data: [...this.data],
      front: this.front,
      rear: this.rear,
      size: this.size,
      flash: this.flash,
    };
  }
}

interface RNode {
  id: number;
  v: number;
  next: number | null;
  slot: number;
  removed: boolean;
}

export class ListRec extends Recorder<ListState> {
  nodes = new Map<number, RNode>();
  head: number | null = null;
  ptr: Record<string, number | null> = {};
  found: number | null = null;
  private nextId = 1;

  create(val: number, slot: number): number {
    const id = this.nextId++;
    this.nodes.set(id, { id, v: val, next: null, slot, removed: false });
    return id;
  }

  node(id: number): RNode {
    const n = this.nodes.get(id);
    if (!n) throw new Error('BrainCode: unknown node ' + id);
    return n;
  }

  /** Node ids reachable from head, in order. */
  chain(): number[] {
    const out: number[] = [];
    let cur = this.head;
    const seen = new Set<number>();
    while (cur !== null && !seen.has(cur)) {
      seen.add(cur);
      out.push(cur);
      cur = this.node(cur).next;
    }
    return out;
  }

  /** Called when a method returns: local variables vanish, orphaned nodes are garbage collected. */
  endMethod(): void {
    this.ptr = {};
    this.found = null;
    const live = new Set(this.chain());
    for (const id of [...this.nodes.keys()]) if (!live.has(id)) this.nodes.delete(id);
  }

  protected state(): ListState {
    const reachable = new Set(this.chain());
    const nodes: ListNodeState[] = [...this.nodes.values()].map((n) => ({
      id: n.id,
      v: n.v,
      next: n.next,
      slot: n.slot,
      removed: n.removed && !reachable.has(n.id),
    }));
    return { kind: 'list', nodes, head: this.head, pointers: { ...this.ptr }, found: this.found };
  }
}
