import { compileFail, throwJava } from './errors';
import { B, C, D, I, LNG, NULL, S, VOID, type JArr, type JBuiltin, type Val } from './values';

/** What the collections need from the interpreter. */
export interface CollCtx {
  str(v: Val): string;
  equals(a: Val, b: Val): boolean;
  hash(v: Val): number;
  /** Natural ordering (Comparable). */
  cmp(a: Val, b: Val): number;
  callFn(f: Val, args: Val[]): Val;
  newId(): number;
  wrapArr(elem: string, data: any[]): JArr;
  touchSeq(c: JBuiltin, i: number, write: boolean): void;
  touchKey(c: JBuiltin, key: Val): void;
}

export interface JList extends JBuiltin {
  items: Val[];
  mod: number;
  immutable: boolean;
}
export interface HEntry {
  key: Val;
  value: Val;
  hash: number;
  seq: number;
}
export interface JMapC extends JBuiltin {
  map: HMap;
  isSet: boolean;
  mod: number;
}
export interface JPQ extends JBuiltin {
  items: Val[];
  /** A comparator (lambda) or null for natural order. */
  cmp: Val | null;
  mod: number;
}
export interface JSB extends JBuiltin {
  s: string;
}
export interface JScan extends JBuiltin {
  text: string;
  pos: number;
}
export interface JRand extends JBuiltin {
  seed: bigint;
}
export interface JEntry extends JBuiltin {
  key: Val;
  value: Val;
  owner: JMapC | null;
}

const LIST_CLASSES = new Set(['ArrayList', 'LinkedList', 'Vector', 'Stack', 'ArrayDeque', 'ImmutableList']);
const MAP_CLASSES = new Set(['HashMap', 'LinkedHashMap', 'TreeMap']);
const SET_CLASSES = new Set(['HashSet', 'LinkedHashSet', 'TreeSet']);
export const isListC = (c: JBuiltin): c is JList => LIST_CLASSES.has(c.cls);
export const isMapC = (c: JBuiltin): c is JMapC => MAP_CLASSES.has(c.cls) || SET_CLASSES.has(c.cls);

export function tableSizeFor(n: number): number {
  let c = 1;
  while (c < n) c *= 2;
  return c;
}

/** Java's HashMap, imitated closely enough that iteration order matches (buckets by hash, insertion order inside a bucket). */
export class HMap {
  cap = 16;
  size = 0;
  seq = 0;
  private table = new Map<number, HEntry[]>();
  private sorted: HEntry[] = [];

  constructor(
    public mode: 'hash' | 'tree' | 'linked',
    private ctx: CollCtx,
    private cmpFn: ((a: Val, b: Val) => number) | null = null,
  ) {}

  private compareKeys(a: Val, b: Val): number {
    return this.cmpFn ? this.cmpFn(a, b) : this.ctx.cmp(a, b);
  }

  /** Index of the first sorted entry whose key is >= `key`, and whether it is an exact match. */
  private lower(key: Val): { i: number; hit: boolean } {
    let lo = 0;
    let hi = this.sorted.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (this.compareKeys(this.sorted[mid].key, key) < 0) lo = mid + 1;
      else hi = mid;
    }
    return { i: lo, hit: lo < this.sorted.length && this.compareKeys(this.sorted[lo].key, key) === 0 };
  }

  find(key: Val): HEntry | undefined {
    if (this.mode === 'tree') {
      if (key.v === null) throwJava('NullPointerException', '');
      const r = this.lower(key);
      return r.hit ? this.sorted[r.i] : undefined;
    }
    const h = this.ctx.hash(key);
    return this.table.get(h)?.find((e) => this.ctx.equals(e.key, key));
  }

  private headSeq = 0;

  /**
   * Stores a value and returns the previous one (or null).
   * `atHead` imitates Java's merge/compute/computeIfAbsent: the new entry goes to the front of its bucket
   * and the table grows before (not after) the insertion.
   */
  put(key: Val, value: Val, atHead = false): Val {
    const found = this.find(key);
    if (found) {
      const old = found.value;
      found.value = value;
      return old;
    }
    const head = atHead && this.mode === 'hash';
    if (head && this.size > this.cap * 0.75) this.cap *= 2;
    const e: HEntry = { key, value, hash: 0, seq: head ? --this.headSeq : this.seq++ };
    if (this.mode === 'tree') {
      this.sorted.splice(this.lower(key).i, 0, e);
    } else {
      e.hash = this.ctx.hash(key);
      const list = this.table.get(e.hash);
      if (list) list.push(e);
      else this.table.set(e.hash, [e]);
    }
    this.size++;
    if (this.mode !== 'tree' && !head && this.size > this.cap * 0.75) this.cap *= 2;
    return NULL;
  }

  remove(key: Val): Val | null {
    const found = this.find(key);
    if (!found) return null;
    if (this.mode === 'tree') this.sorted.splice(this.lower(key).i, 1);
    else {
      const list = this.table.get(found.hash)!;
      list.splice(list.indexOf(found), 1);
      if (list.length === 0) this.table.delete(found.hash);
    }
    this.size--;
    return found.value;
  }

  clear(): void {
    this.table.clear();
    this.sorted = [];
    this.size = 0;
  }

  bucketOf(e: HEntry): number {
    return (e.hash ^ (e.hash >>> 16)) & (this.cap - 1);
  }

  /** Entries in the order Java would iterate them. */
  entries(): HEntry[] {
    if (this.mode === 'tree') return [...this.sorted];
    const all: HEntry[] = [];
    for (const list of this.table.values()) all.push(...list);
    if (this.mode === 'linked') return all.sort((a, b) => a.seq - b.seq);
    return all.sort((a, b) => this.bucketOf(a) - this.bucketOf(b) || a.seq - b.seq);
  }
}

// ---------- constructing ----------

const idx = (ctx: CollCtx, cls: string): JBuiltin => ({ kind: 'coll', id: ctx.newId(), cls });

const val = (c: JBuiltin): Val => ({ t: c.cls, v: c });

export function newList(ctx: CollCtx, cls: string, items: Val[] = [], immutable = false): JList {
  return { ...idx(ctx, cls), items, mod: 0, immutable };
}

export function newMapC(ctx: CollCtx, cls: string, cmp: ((a: Val, b: Val) => number) | null = null): JMapC {
  const mode = cls.startsWith('Tree') ? 'tree' : cls.startsWith('Linked') ? 'linked' : 'hash';
  return { ...idx(ctx, cls), map: new HMap(mode, ctx, cmp), isSet: SET_CLASSES.has(cls), mod: 0 };
}

/** Everything a for-each loop (or addAll) sees when it walks a collection. */
export function elementsOf(c: JBuiltin): Val[] {
  if (isListC(c)) return [...c.items];
  if (isMapC(c)) {
    const es = c.map.entries();
    return c.isSet ? es.map((e) => e.key) : es.map((e) => entryVal(c, e));
  }
  if (c.cls === 'PriorityQueue') return [...(c as JPQ).items];
  return compileFail(`${c.cls} cannot be used in a for-each loop`);
}

function entryVal(owner: JMapC | null, e: HEntry): Val {
  const en: JEntry = { kind: 'coll', id: 0, cls: 'Entry', key: e.key, value: e.value, owner };
  (en as any).entry = e;
  return val(en);
}

/** A lambda, or an object of a class that implements Comparator. */
const isCallable = (x: Val): boolean => x.t === 'lambda' || (x.v !== null && typeof x.v === 'object' && x.v.kind === 'obj');

const comparatorFn = (ctx: CollCtx, cmp: Val | null): ((a: Val, b: Val) => number) | null =>
  cmp && cmp.v !== null ? (a, b) => ctx.callFn(cmp, [a, b]).v : null;

export function createColl(ctx: CollCtx, cls: string, args: Val[]): JBuiltin | null {
  const a0 = args[0];
  switch (cls) {
    case 'ArrayList':
    case 'LinkedList':
    case 'Vector':
    case 'Stack':
    case 'ArrayDeque': {
      const l = newList(ctx, cls);
      if (a0 && a0.t !== 'int') {
        if (a0.v === null) throwJava('NullPointerException', '');
        l.items = elementsOf(a0.v as JBuiltin);
      } else if (a0 && a0.v < 0) throwJava('IllegalArgumentException', `Illegal Capacity: ${a0.v}`);
      return l;
    }
    case 'PriorityQueue': {
      const q: JPQ = { ...idx(ctx, cls), items: [], cmp: null, mod: 0 };
      const f = args.find(isCallable);
      if (f) q.cmp = f;
      const src = args.find((x) => x.v !== null && typeof x.v === 'object' && x.v.kind === 'coll');
      if (src) {
        q.items = elementsOf(src.v);
        if (src.t !== 'PriorityQueue') for (let i = (q.items.length >>> 1) - 1; i >= 0; i--) siftDown(ctx, q, i, q.items[i], q.items.length);
      }
      return q;
    }
    case 'HashMap':
    case 'LinkedHashMap':
    case 'TreeMap':
    case 'HashSet':
    case 'LinkedHashSet':
    case 'TreeSet': {
      const f = args.find(isCallable);
      const m = newMapC(ctx, cls, comparatorFn(ctx, f ?? null));
      if (a0 && a0.t === 'int') {
        if (m.map.mode !== 'tree') m.map.cap = tableSizeFor(a0.v);
      } else if (a0 && !isCallable(a0)) {
        if (a0.v === null) throwJava('NullPointerException', '');
        const src = a0.v as JBuiltin;
        const items = elementsOf(src);
        if (m.map.mode !== 'tree') {
          m.map.cap = m.isSet ? tableSizeFor(Math.max(Math.floor(items.length / 0.75) + 1, 16)) : tableSizeFor(Math.max(Math.floor(items.length / 0.75 + 1), 1));
        }
        if (m.isSet) for (const it of items) m.map.put(it, B(true));
        else for (const it of items) m.map.put((it.v as JEntry).key, (it.v as JEntry).value);
      }
      return m;
    }
    case 'StringBuilder':
    case 'StringBuffer': {
      const sb: JSB = { ...idx(ctx, 'StringBuilder'), s: '' };
      if (a0 && a0.t !== 'int') sb.s = ctx.str(a0);
      return sb;
    }
    case 'Scanner':
      return { ...idx(ctx, 'Scanner'), text: ctx.str(a0 ?? S('')), pos: 0 } as JScan;
    case 'Random': {
      const seed = a0 ? BigInt(Math.trunc(a0.v)) : BigInt(Math.floor(Math.random() * 2 ** 48));
      return { ...idx(ctx, 'Random'), seed: (seed ^ 0x5deece66dn) & ((1n << 48n) - 1n) } as JRand;
    }
    default:
      return null;
  }
}

// ---------- priority queue (the same sift code as java.util.PriorityQueue) ----------

function pqCmp(ctx: CollCtx, q: JPQ, a: Val, b: Val): number {
  return q.cmp ? ctx.callFn(q.cmp, [a, b]).v : ctx.cmp(a, b);
}

function siftUp(ctx: CollCtx, q: JPQ, k: number, x: Val): void {
  while (k > 0) {
    const parent = (k - 1) >>> 1;
    const e = q.items[parent];
    if (pqCmp(ctx, q, x, e) >= 0) break;
    q.items[k] = e;
    k = parent;
  }
  q.items[k] = x;
}

function siftDown(ctx: CollCtx, q: JPQ, k: number, x: Val, n: number): void {
  const half = n >>> 1;
  while (k < half) {
    let child = 2 * k + 1;
    let c = q.items[child];
    const right = child + 1;
    if (right < n && pqCmp(ctx, q, c, q.items[right]) > 0) c = q.items[(child = right)];
    if (pqCmp(ctx, q, x, c) <= 0) break;
    q.items[k] = c;
    k = child;
  }
  q.items[k] = x;
}

function pqRemoveAt(ctx: CollCtx, q: JPQ, i: number): void {
  const s = q.items.length - 1;
  q.mod++;
  if (s === i) q.items.pop();
  else {
    const moved = q.items[s];
    q.items.pop();
    siftDown(ctx, q, i, moved, s);
    if (q.items[i] === moved) siftUp(ctx, q, i, moved);
  }
}

// ---------- text, equality and hashing ----------

export function collToString(ctx: CollCtx, c: JBuiltin): string {
  const strs = (vs: Val[]): string => `[${vs.map((v) => (v.v === c ? '(this Collection)' : ctx.str(v))).join(', ')}]`;
  if (isListC(c)) return strs(c.items);
  if (c.cls === 'PriorityQueue') return strs((c as JPQ).items);
  if (isMapC(c)) {
    const es = c.map.entries();
    if (c.isSet) return strs(es.map((e) => e.key));
    return `{${es.map((e) => `${ctx.str(e.key)}=${ctx.str(e.value)}`).join(', ')}}`;
  }
  if (c.cls === 'StringBuilder') return (c as JSB).s;
  if (c.cls === 'Entry') return `${ctx.str((c as JEntry).key)}=${ctx.str((c as JEntry).value)}`;
  return `${c.cls}@${c.id.toString(16)}`;
}

export function collEquals(ctx: CollCtx, a: JBuiltin, b: JBuiltin): boolean {
  if (a === b) return true;
  if (isListC(a) && isListC(b)) {
    return a.cls !== 'ArrayDeque' && b.cls !== 'ArrayDeque' && a.items.length === b.items.length && a.items.every((x, i) => ctx.equals(x, b.items[i]));
  }
  if (isMapC(a) && isMapC(b) && a.isSet === b.isSet) {
    if (a.map.size !== b.map.size) return false;
    return a.map.entries().every((e) => {
      const o = b.map.find(e.key);
      return !!o && (a.isSet || ctx.equals(e.value, o.value));
    });
  }
  if (a.cls === 'Entry' && b.cls === 'Entry') return ctx.equals((a as JEntry).key, (b as JEntry).key) && ctx.equals((a as JEntry).value, (b as JEntry).value);
  return false;
}

export function collHash(ctx: CollCtx, c: JBuiltin): number {
  if (isListC(c)) return c.items.reduce((h, x) => (Math.imul(31, h) + ctx.hash(x)) | 0, 1);
  if (isMapC(c)) return c.map.entries().reduce((h, e) => (h + (c.isSet ? ctx.hash(e.key) : ctx.hash(e.key) ^ ctx.hash(e.value))) | 0, 0);
  if (c.cls === 'Entry') return ctx.hash((c as JEntry).key) ^ ctx.hash((c as JEntry).value);
  return c.id;
}

// ---------- methods ----------

const noSuch = (): never => throwJava('NoSuchElementException', '');
const oob = (i: number, n: number, linked = false): never =>
  throwJava('IndexOutOfBoundsException', linked ? `Index: ${i}, Size: ${n}` : `Index ${i} out of bounds for length ${n}`);

function sortList(ctx: CollCtx, items: Val[], cmp: Val | null): void {
  const f = comparatorFn(ctx, cmp);
  items.sort(f ?? ((a, b) => ctx.cmp(a, b)));
}

function listMethod(ctx: CollCtx, l: JList, name: string, args: Val[], objRemove: boolean): Val | undefined {
  const n = l.items.length;
  const isStack = l.cls === 'Stack';
  const deque = l.cls === 'ArrayDeque' || l.cls === 'LinkedList';
  const changing = (): void => {
    if (l.immutable) throwJava('UnsupportedOperationException', '');
    l.mod++;
  };
  const first = (): Val => (n === 0 ? noSuch() : l.items[0]);
  const last = (): Val => (n === 0 ? noSuch() : l.items[n - 1]);
  switch (name) {
    case 'size': return I(n);
    case 'isEmpty':
    case 'empty': return B(n === 0);
    case 'get': {
      const i = args[0].v as number;
      if (i < 0 || i >= n) oob(i, n, l.cls === 'LinkedList');
      ctx.touchSeq(l, i, false);
      return l.items[i];
    }
    case 'set': {
      if (l.immutable) throwJava('UnsupportedOperationException', '');
      const i = args[0].v as number;
      if (i < 0 || i >= n) oob(i, n, l.cls === 'LinkedList');
      const old = l.items[i];
      l.items[i] = args[1];
      ctx.touchSeq(l, i, true);
      return old;
    }
    case 'add':
    case 'addLast':
    case 'offer':
    case 'offerLast':
    case 'addElement': {
      changing();
      if (args.length === 2) {
        const i = args[0].v as number;
        if (i < 0 || i > n) oob(i, n, l.cls === 'LinkedList');
        l.items.splice(i, 0, args[1]);
        ctx.touchSeq(l, i, true);
        return VOID;
      }
      l.items.push(args[0]);
      ctx.touchSeq(l, n, true);
      return name === 'addLast' ? VOID : B(true);
    }
    case 'addFirst':
    case 'offerFirst':
      changing();
      l.items.unshift(args[0]);
      ctx.touchSeq(l, 0, true);
      return name === 'addFirst' ? VOID : B(true);
    case 'push':
      changing();
      if (isStack) {
        l.items.push(args[0]);
        ctx.touchSeq(l, n, true);
      } else {
        l.items.unshift(args[0]);
        ctx.touchSeq(l, 0, true);
      }
      return args[0];
    case 'pop': {
      if (isStack) {
        if (n === 0) throwJava('EmptyStackException', '');
        changing();
        ctx.touchSeq(l, n - 1, false);
        return l.items.pop()!;
      }
      changing();
      const v = first();
      ctx.touchSeq(l, 0, false);
      return l.items.shift() ?? v;
    }
    case 'peek': {
      if (isStack) {
        if (n === 0) throwJava('EmptyStackException', '');
        ctx.touchSeq(l, n - 1, false);
        return l.items[n - 1];
      }
      if (n === 0) return NULL;
      ctx.touchSeq(l, 0, false);
      return l.items[0];
    }
    case 'peekFirst':
      if (n === 0) return NULL;
      ctx.touchSeq(l, 0, false);
      return l.items[0];
    case 'peekLast':
      if (n === 0) return NULL;
      ctx.touchSeq(l, n - 1, false);
      return l.items[n - 1];
    case 'element':
    case 'getFirst':
    case 'firstElement':
      ctx.touchSeq(l, 0, false);
      return first();
    case 'getLast':
    case 'lastElement':
      ctx.touchSeq(l, n - 1, false);
      return last();
    case 'poll':
    case 'pollFirst':
      if (n === 0) return NULL;
      changing();
      ctx.touchSeq(l, 0, false);
      return l.items.shift()!;
    case 'pollLast':
      if (n === 0) return NULL;
      changing();
      ctx.touchSeq(l, n - 1, false);
      return l.items.pop()!;
    case 'removeFirst':
      first();
      changing();
      ctx.touchSeq(l, 0, false);
      return l.items.shift()!;
    case 'removeLast':
      last();
      changing();
      ctx.touchSeq(l, n - 1, false);
      return l.items.pop()!;
    case 'remove': {
      if (args.length === 0) {
        if (!deque) return undefined;
        first();
        changing();
        ctx.touchSeq(l, 0, false);
        return l.items.shift()!;
      }
      if (args[0].t === 'int' && !objRemove && !deque) {
        const i = args[0].v as number;
        if (i < 0 || i >= n) oob(i, n, l.cls === 'LinkedList');
        changing();
        ctx.touchSeq(l, i, false);
        return l.items.splice(i, 1)[0];
      }
      if (args[0].t === 'int' && !objRemove && l.cls === 'LinkedList') {
        const i = args[0].v as number;
        if (i < 0 || i >= n) oob(i, n, true);
        changing();
        return l.items.splice(i, 1)[0];
      }
      const at = l.items.findIndex((x) => ctx.equals(x, args[0]));
      if (at < 0) return B(false);
      changing();
      ctx.touchSeq(l, at, false);
      l.items.splice(at, 1);
      return B(true);
    }
    case 'removeElement':
    case 'removeFirstOccurrence': {
      const at = l.items.findIndex((x) => ctx.equals(x, args[0]));
      if (at < 0) return B(false);
      changing();
      l.items.splice(at, 1);
      return B(true);
    }
    case 'contains': return B(l.items.some((x) => ctx.equals(x, args[0])));
    case 'indexOf': return I(l.items.findIndex((x) => ctx.equals(x, args[0])));
    case 'lastIndexOf': {
      for (let i = n - 1; i >= 0; i--) if (ctx.equals(l.items[i], args[0])) return I(i);
      return I(-1);
    }
    case 'search': {
      for (let i = n - 1; i >= 0; i--) if (ctx.equals(l.items[i], args[0])) return I(n - i);
      return I(-1);
    }
    case 'clear':
      changing();
      l.items.length = 0;
      return VOID;
    case 'addAll': {
      changing();
      const src = elementsOf(args[args.length - 1].v as JBuiltin);
      if (args.length === 2) l.items.splice(args[0].v as number, 0, ...src);
      else l.items.push(...src);
      return B(src.length > 0);
    }
    case 'removeAll':
    case 'retainAll': {
      changing();
      const other = elementsOf(args[0].v as JBuiltin);
      const keep = name === 'retainAll';
      const before = l.items.length;
      l.items = l.items.filter((x) => other.some((o) => ctx.equals(x, o)) === keep);
      return B(l.items.length !== before);
    }
    case 'containsAll': return B(elementsOf(args[0].v as JBuiltin).every((o) => l.items.some((x) => ctx.equals(x, o))));
    case 'removeIf': {
      changing();
      const before = l.items.length;
      l.items = l.items.filter((x) => !ctx.callFn(args[0], [x]).v);
      return B(l.items.length !== before);
    }
    case 'forEach':
      for (const x of [...l.items]) ctx.callFn(args[0], [x]);
      return VOID;
    case 'replaceAll':
      l.items = l.items.map((x) => ctx.callFn(args[0], [x]));
      return VOID;
    case 'sort':
      if (l.immutable) throwJava('UnsupportedOperationException', '');
      sortList(ctx, l.items, args[0] ?? null);
      l.mod++;
      return VOID;
    case 'subList': {
      const a = args[0].v as number;
      const b = args[1].v as number;
      if (a < 0) throwJava('IndexOutOfBoundsException', `fromIndex = ${a}`);
      if (b > n) throwJava('IndexOutOfBoundsException', `toIndex = ${b}`);
      if (a > b) throwJava('IllegalArgumentException', `fromIndex(${a}) > toIndex(${b})`);
      return val(newList(ctx, 'ArrayList', l.items.slice(a, b)));
    }
    case 'reversed': return val(newList(ctx, 'ArrayList', [...l.items].reverse()));
    case 'toArray': return { t: 'Object[]', v: ctx.wrapArr('Object', l.items.map((x) => x.v)) };
    case 'ensureCapacity':
    case 'trimToSize': return VOID;
    default: return undefined;
  }
}

function pqMethod(ctx: CollCtx, q: JPQ, name: string, args: Val[]): Val | undefined {
  const n = q.items.length;
  switch (name) {
    case 'size': return I(n);
    case 'isEmpty': return B(n === 0);
    case 'add':
    case 'offer': {
      if (args[0].v === null) throwJava('NullPointerException', '');
      q.mod++;
      q.items.push(args[0]);
      if (n === 0 && !q.cmp) pqCmp(ctx, q, args[0], args[0]);
      siftUp(ctx, q, n, args[0]);
      ctx.touchSeq(q, 0, true);
      return B(true);
    }
    case 'peek': return n === 0 ? NULL : q.items[0];
    case 'element': return n === 0 ? noSuch() : q.items[0];
    case 'poll':
    case 'remove': {
      if (name === 'remove' && args.length === 1) {
        const at = q.items.findIndex((x) => ctx.equals(x, args[0]));
        if (at < 0) return B(false);
        pqRemoveAt(ctx, q, at);
        return B(true);
      }
      if (n === 0) return name === 'poll' ? NULL : noSuch();
      q.mod++;
      const result = q.items[0];
      const x = q.items[n - 1];
      q.items.pop();
      if (n - 1 > 0) siftDown(ctx, q, 0, x, n - 1);
      ctx.touchSeq(q, 0, false);
      return result;
    }
    case 'contains': return B(q.items.some((x) => ctx.equals(x, args[0])));
    case 'clear':
      q.mod++;
      q.items.length = 0;
      return VOID;
    case 'addAll':
      for (const x of elementsOf(args[0].v as JBuiltin)) pqMethod(ctx, q, 'add', [x]);
      return B(true);
    case 'forEach':
      for (const x of [...q.items]) ctx.callFn(args[0], [x]);
      return VOID;
    default: return undefined;
  }
}

function mapMethod(ctx: CollCtx, m: JMapC, name: string, args: Val[]): Val | undefined {
  const mp = m.map;
  const tree = mp.mode === 'tree';
  const entryList = (): HEntry[] => mp.entries();
  const touch = (k: Val): void => ctx.touchKey(m, k);
  const nav = (
    pick: (es: HEntry[], k: Val) => HEntry | undefined,
    asEntry: boolean,
  ): Val => {
    const e = pick(entryList(), args[0]);
    if (!e) return NULL;
    return asEntry ? entryVal(m, e) : e.key;
  };
  if (m.isSet) {
    switch (name) {
      case 'add': {
        if (mp.find(args[0])) return B(false);
        m.mod++;
        mp.put(args[0], B(true));
        touch(args[0]);
        return B(true);
      }
      case 'contains': {
        touch(args[0]);
        return B(!!mp.find(args[0]));
      }
      case 'remove': {
        const had = mp.remove(args[0]) !== null;
        if (had) m.mod++;
        return B(had);
      }
      case 'addAll': {
        let changed = false;
        for (const x of elementsOf(args[0].v as JBuiltin)) if (!mp.find(x)) {
          mp.put(x, B(true));
          changed = true;
        }
        if (changed) m.mod++;
        return B(changed);
      }
      case 'removeAll': {
        let changed = false;
        for (const x of elementsOf(args[0].v as JBuiltin)) if (mp.remove(x) !== null) changed = true;
        if (changed) m.mod++;
        return B(changed);
      }
      case 'retainAll': {
        const other = elementsOf(args[0].v as JBuiltin);
        let changed = false;
        for (const e of entryList()) if (!other.some((o) => ctx.equals(o, e.key))) {
          mp.remove(e.key);
          changed = true;
        }
        if (changed) m.mod++;
        return B(changed);
      }
      case 'containsAll': return B(elementsOf(args[0].v as JBuiltin).every((x) => !!mp.find(x)));
      case 'removeIf': {
        let changed = false;
        for (const e of entryList()) if (ctx.callFn(args[0], [e.key]).v) {
          mp.remove(e.key);
          changed = true;
        }
        if (changed) m.mod++;
        return B(changed);
      }
      case 'forEach':
        for (const e of entryList()) ctx.callFn(args[0], [e.key]);
        return VOID;
      case 'first': {
        if (!tree) return undefined;
        const es = entryList();
        return es.length ? es[0].key : noSuch();
      }
      case 'last': {
        if (!tree) return undefined;
        const es = entryList();
        return es.length ? es[es.length - 1].key : noSuch();
      }
      case 'pollFirst': {
        const es = entryList();
        if (!es.length) return NULL;
        mp.remove(es[0].key);
        m.mod++;
        return es[0].key;
      }
      case 'pollLast': {
        const es = entryList();
        if (!es.length) return NULL;
        mp.remove(es[es.length - 1].key);
        m.mod++;
        return es[es.length - 1].key;
      }
      case 'floor': return nav((es, k) => [...es].reverse().find((e) => ctx.cmp(e.key, k) <= 0), false);
      case 'lower': return nav((es, k) => [...es].reverse().find((e) => ctx.cmp(e.key, k) < 0), false);
      case 'ceiling': return nav((es, k) => es.find((e) => ctx.cmp(e.key, k) >= 0), false);
      case 'higher': return nav((es, k) => es.find((e) => ctx.cmp(e.key, k) > 0), false);
      case 'toArray': return { t: 'Object[]', v: ctx.wrapArr('Object', entryList().map((e) => e.key.v)) };
      default: break;
    }
  } else {
    switch (name) {
      case 'put': {
        const had = !!mp.find(args[0]);
        if (!had) m.mod++;
        touch(args[0]);
        return mp.put(args[0], args[1]);
      }
      case 'get': {
        touch(args[0]);
        return mp.find(args[0])?.value ?? NULL;
      }
      case 'getOrDefault': {
        touch(args[0]);
        return mp.find(args[0])?.value ?? args[1];
      }
      case 'containsKey': {
        touch(args[0]);
        return B(!!mp.find(args[0]));
      }
      case 'containsValue': return B(entryList().some((e) => ctx.equals(e.value, args[0])));
      case 'remove': {
        const old = mp.remove(args[0]);
        if (old !== null) m.mod++;
        return old ?? NULL;
      }
      case 'putIfAbsent': {
        const e = mp.find(args[0]);
        if (e && e.value.v !== null) return e.value;
        if (!e) m.mod++;
        touch(args[0]);
        mp.put(args[0], args[1]);
        return NULL;
      }
      case 'computeIfAbsent': {
        const e = mp.find(args[0]);
        if (e && e.value.v !== null) return e.value;
        const v = ctx.callFn(args[1], [args[0]]);
        if (v.v !== null) {
          if (!e) m.mod++;
          mp.put(args[0], v, true);
          touch(args[0]);
        }
        return v;
      }
      case 'computeIfPresent': {
        const e = mp.find(args[0]);
        if (!e || e.value.v === null) return NULL;
        const v = ctx.callFn(args[1], [args[0], e.value]);
        if (v.v === null) {
          mp.remove(args[0]);
          m.mod++;
        } else e.value = v;
        touch(args[0]);
        return v;
      }
      case 'compute': {
        const e = mp.find(args[0]);
        const v = ctx.callFn(args[1], [args[0], e ? e.value : NULL]);
        if (v.v === null) {
          if (e) {
            mp.remove(args[0]);
            m.mod++;
          }
        } else {
          if (!e) m.mod++;
          mp.put(args[0], v, true);
        }
        touch(args[0]);
        return v;
      }
      case 'merge': {
        const e = mp.find(args[0]);
        if (!e || e.value.v === null) {
          if (!e) m.mod++;
          mp.put(args[0], args[1], true);
          touch(args[0]);
          return args[1];
        }
        const v = ctx.callFn(args[2], [e.value, args[1]]);
        if (v.v === null) {
          mp.remove(args[0]);
          m.mod++;
        } else e.value = v;
        touch(args[0]);
        return v;
      }
      case 'putAll':
        for (const en of elementsOf(args[0].v as JBuiltin)) {
          const e = en.v as JEntry;
          if (!mp.find(e.key)) m.mod++;
          mp.put(e.key, e.value);
        }
        return VOID;
      case 'keySet':
      case 'navigableKeySet': {
        const s = newMapC(ctx, 'LinkedHashSet');
        for (const e of entryList()) s.map.put(e.key, B(true));
        return val(s);
      }
      case 'values': return val(newList(ctx, 'ArrayList', entryList().map((e) => e.value)));
      case 'entrySet': {
        const s = newList(ctx, 'ArrayList', entryList().map((e) => entryVal(m, e)));
        return val(s);
      }
      case 'forEach':
        for (const e of entryList()) ctx.callFn(args[0], [e.key, e.value]);
        return VOID;
      case 'replaceAll':
        for (const e of entryList()) e.value = ctx.callFn(args[0], [e.key, e.value]);
        return VOID;
      case 'firstKey':
      case 'lastKey': {
        if (!tree) return undefined;
        const es = entryList();
        if (!es.length) return noSuch();
        return name === 'firstKey' ? es[0].key : es[es.length - 1].key;
      }
      case 'firstEntry': return tree ? (entryList()[0] ? entryVal(m, entryList()[0]) : NULL) : undefined;
      case 'lastEntry': {
        if (!tree) return undefined;
        const es = entryList();
        return es.length ? entryVal(m, es[es.length - 1]) : NULL;
      }
      case 'pollFirstEntry': {
        const es = entryList();
        if (!es.length) return NULL;
        mp.remove(es[0].key);
        m.mod++;
        return entryVal(null, es[0]);
      }
      case 'floorKey': return nav((es, k) => [...es].reverse().find((e) => ctx.cmp(e.key, k) <= 0), false);
      case 'lowerKey': return nav((es, k) => [...es].reverse().find((e) => ctx.cmp(e.key, k) < 0), false);
      case 'ceilingKey': return nav((es, k) => es.find((e) => ctx.cmp(e.key, k) >= 0), false);
      case 'higherKey': return nav((es, k) => es.find((e) => ctx.cmp(e.key, k) > 0), false);
      case 'floorEntry': return nav((es, k) => [...es].reverse().find((e) => ctx.cmp(e.key, k) <= 0), true);
      case 'ceilingEntry': return nav((es, k) => es.find((e) => ctx.cmp(e.key, k) >= 0), true);
      default: break;
    }
  }
  switch (name) {
    case 'size': return I(mp.size);
    case 'isEmpty': return B(mp.size === 0);
    case 'clear':
      mp.clear();
      m.mod++;
      return VOID;
    default: return undefined;
  }
}

function entryMethod(e: JEntry, name: string, args: Val[]): Val | undefined {
  switch (name) {
    case 'getKey': return e.key;
    case 'getValue': return e.value;
    case 'setValue': {
      const old = e.value;
      e.value = args[0];
      const he = (e as any).entry as HEntry | undefined;
      if (he) he.value = args[0];
      return old;
    }
    default: return undefined;
  }
}

function sbMethod(ctx: CollCtx, sb: JSB, name: string, args: Val[]): Val | undefined {
  const self = val(sb);
  const n = sb.s.length;
  const textOf = (v: Val): string => (v.t === 'char[]' && v.v ? (v.v as JArr).data.map((c) => String.fromCharCode(c)).join('') : ctx.str(v));
  switch (name) {
    case 'append': sb.s += textOf(args[0]); return self;
    case 'toString': return S(sb.s);
    case 'length': return I(n);
    case 'isEmpty': return B(n === 0);
    case 'charAt': {
      const i = args[0].v as number;
      if (i < 0 || i >= n) throwJava('StringIndexOutOfBoundsException', `index ${i},length ${n}`);
      return C(sb.s.charCodeAt(i));
    }
    case 'reverse': sb.s = [...sb.s].reverse().join(''); return self;
    case 'insert': {
      const i = args[0].v as number;
      if (i < 0 || i > n) throwJava('StringIndexOutOfBoundsException', `offset ${i}, length ${n}`);
      sb.s = sb.s.slice(0, i) + textOf(args[1]) + sb.s.slice(i);
      return self;
    }
    case 'deleteCharAt': {
      const i = args[0].v as number;
      if (i < 0 || i >= n) throwJava('StringIndexOutOfBoundsException', `index ${i},length ${n}`);
      sb.s = sb.s.slice(0, i) + sb.s.slice(i + 1);
      return self;
    }
    case 'delete': {
      const a = args[0].v as number;
      const b = Math.min(args[1].v as number, n);
      if (a < 0 || a > b) throwJava('StringIndexOutOfBoundsException', `start ${a}, end ${b}, length ${n}`);
      sb.s = sb.s.slice(0, a) + sb.s.slice(b);
      return self;
    }
    case 'replace': {
      const a = args[0].v as number;
      const b = Math.min(args[1].v as number, n);
      sb.s = sb.s.slice(0, a) + ctx.str(args[2]) + sb.s.slice(b);
      return self;
    }
    case 'setCharAt': {
      const i = args[0].v as number;
      if (i < 0 || i >= n) throwJava('StringIndexOutOfBoundsException', `index ${i},length ${n}`);
      sb.s = sb.s.slice(0, i) + String.fromCharCode(args[1].v) + sb.s.slice(i + 1);
      return VOID;
    }
    case 'setLength': {
      const k = args[0].v as number;
      sb.s = k <= n ? sb.s.slice(0, k) : sb.s + '\0'.repeat(k - n);
      return VOID;
    }
    case 'indexOf': return I(sb.s.indexOf(ctx.str(args[0]), args[1] ? args[1].v : 0));
    case 'lastIndexOf': return I(sb.s.lastIndexOf(ctx.str(args[0])));
    case 'substring': {
      const a = args[0].v as number;
      const b = args.length > 1 ? (args[1].v as number) : n;
      if (a < 0 || b > n || a > b) throwJava('StringIndexOutOfBoundsException', `start ${a}, end ${b}, length ${n}`);
      return S(sb.s.slice(a, b));
    }
    case 'equals': return B(args[0].v === sb);
    case 'compareTo': return I(sb.s < ctx.str(args[0]) ? -1 : sb.s > ctx.str(args[0]) ? 1 : 0);
    default: return undefined;
  }
}

function scanMethod(sc: JScan, name: string): Val | undefined {
  const skipWs = (from: number): number => {
    let p = from;
    while (p < sc.text.length && /\s/.test(sc.text[p])) p++;
    return p;
  };
  const peekToken = (): { tok: string; end: number } | null => {
    const p = skipWs(sc.pos);
    if (p >= sc.text.length) return null;
    let e = p;
    while (e < sc.text.length && !/\s/.test(sc.text[e])) e++;
    return { tok: sc.text.slice(p, e), end: e };
  };
  const take = (): string => {
    const t = peekToken();
    if (!t) return noSuch();
    sc.pos = t.end;
    return t.tok;
  };
  switch (name) {
    case 'hasNext': return B(peekToken() !== null);
    case 'hasNextInt':
    case 'hasNextLong': return B(/^[+-]?\d+$/.test(peekToken()?.tok ?? ''));
    case 'hasNextDouble': return B(peekToken() !== null && !Number.isNaN(Number(peekToken()!.tok)));
    case 'hasNextLine': return B(sc.pos < sc.text.length);
    case 'next': return S(take());
    case 'nextInt':
    case 'nextLong': {
      const t = peekToken();
      if (!t) return noSuch();
      if (!/^[+-]?\d+$/.test(t.tok)) throwJava('InputMismatchException', `For input string: "${t.tok}"`);
      sc.pos = t.end;
      const x = Number(t.tok);
      if (name === 'nextInt' && (x > 2147483647 || x < -2147483648)) throwJava('InputMismatchException', `For input string: "${t.tok}"`);
      return name === 'nextInt' ? I(x) : LNG(x);
    }
    case 'nextDouble': {
      const t = peekToken();
      if (!t) return noSuch();
      if (Number.isNaN(Number(t.tok))) throwJava('InputMismatchException', `For input string: "${t.tok}"`);
      sc.pos = t.end;
      return D(Number(t.tok));
    }
    case 'nextBoolean': return B(take().toLowerCase() === 'true');
    case 'nextLine': {
      if (sc.pos >= sc.text.length) throwJava('NoSuchElementException', 'No line found');
      let e = sc.text.indexOf('\n', sc.pos);
      if (e < 0) e = sc.text.length;
      const line = sc.text.slice(sc.pos, e).replace(/\r$/, '');
      sc.pos = Math.min(e + 1, sc.text.length);
      return S(line);
    }
    case 'close': return VOID;
    default: return undefined;
  }
}

function randMethod(r: JRand, name: string, args: Val[]): Val | undefined {
  const mask = (1n << 48n) - 1n;
  const next = (bits: number): number => {
    r.seed = (r.seed * 0x5deece66dn + 0xbn) & mask;
    return Number(BigInt.asIntN(32, r.seed >> BigInt(48 - bits)));
  };
  const nextInt = (): number => next(32);
  const bounded = (bound: number): number => {
    if (bound <= 0) throwJava('IllegalArgumentException', 'bound must be positive');
    let rr = next(31);
    const m = bound - 1;
    if ((bound & m) === 0) return Number((BigInt(bound) * BigInt(rr)) >> 31n);
    let u = rr;
    for (;;) {
      rr = u % bound;
      if (((u - rr + m) | 0) >= 0) break;
      u = next(31);
    }
    return rr;
  };
  switch (name) {
    case 'nextInt': {
      if (args.length === 0) return I(nextInt());
      if (args.length === 1) return I(bounded(args[0].v));
      const origin = args[0].v as number;
      const bound = args[1].v as number;
      if (origin >= bound) throwJava('IllegalArgumentException', 'bound must be greater than origin');
      let rr = nextInt();
      const n = (bound - origin) | 0;
      const m = (n - 1) | 0;
      if (n > 0) {
        if ((n & m) === 0) rr = ((rr & m) + origin) | 0;
        else {
          for (let u = rr >>> 1; ((u + m - (rr = u % n)) | 0) < 0; u = nextInt() >>> 1) {
            /* retry */
          }
          rr = (rr + origin) | 0;
        }
      } else while (rr < origin || rr >= bound) rr = nextInt();
      return I(rr);
    }
    case 'nextDouble': return D((next(26) * 134217728 + next(27)) / 9007199254740992);
    case 'nextBoolean': return B(next(1) !== 0);
    case 'nextLong': return LNG(Number((BigInt(next(32)) << 32n) + BigInt(next(32))));
    default: return undefined;
  }
}

/** Calls a method of a built-in object. Returns undefined when the method does not exist. */
export function callColl(ctx: CollCtx, c: JBuiltin, name: string, args: Val[], objRemove = false): Val | undefined {
  switch (name) {
    case 'toString':
      if (args.length === 0) return S(collToString(ctx, c));
      break;
    case 'equals':
      if (args.length === 1) return B(args[0].v !== null && typeof args[0].v === 'object' && args[0].v.kind === 'coll' && collEquals(ctx, c, args[0].v));
      break;
    case 'hashCode':
      if (args.length === 0) return I(collHash(ctx, c));
      break;
    default:
      break;
  }
  if (isListC(c)) return listMethod(ctx, c, name, args, objRemove);
  if (isMapC(c)) return mapMethod(ctx, c, name, args);
  switch (c.cls) {
    case 'PriorityQueue': return pqMethod(ctx, c as JPQ, name, args);
    case 'StringBuilder': return sbMethod(ctx, c as JSB, name, args);
    case 'Scanner': return scanMethod(c as JScan, name);
    case 'Random': return randMethod(c as JRand, name, args);
    case 'Entry': return entryMethod(c as JEntry, name, args);
    default: return undefined;
  }
}

/** Comparison of two values in natural order, used by sort, TreeMap and PriorityQueue for built-in types. */
export function naturalCompare(a: Val, b: Val): number | null {
  if (a.v === null || b.v === null) return throwJava('NullPointerException', '');
  if ((a.t === 'int' || a.t === 'long' || a.t === 'double' || a.t === 'char') && (b.t === 'int' || b.t === 'long' || b.t === 'double' || b.t === 'char')) {
    return a.v < b.v ? -1 : a.v > b.v ? 1 : 0;
  }
  if (a.t === 'String' && b.t === 'String') {
    const x: string = a.v;
    const y: string = b.v;
    const n = Math.min(x.length, y.length);
    for (let k = 0; k < n; k++) if (x.charCodeAt(k) !== y.charCodeAt(k)) return x.charCodeAt(k) - y.charCodeAt(k);
    return x.length - y.length;
  }
  if (a.t === 'boolean' && b.t === 'boolean') return a.v === b.v ? 0 : a.v ? 1 : -1;
  return null;
}
