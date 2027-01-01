import type {
  ArrayState, ListNodeState, ListState, LiveVisual, MapState, Mark, SeqState, TreeNodeState, TreeState,
} from '../core/types';
import type { ClassInfo } from './classes';
import { isListC, isMapC, type JList, type JMapC, type JPQ } from './collections';
import { elemOf, fmtDouble, isArrT, show, type JArr, type JBuiltin, type JObj, type Val, type Var } from './values';

const DRAW_MAX = 24;
const NODE_MAX = 40;
const DRAWABLE = new Set(['int', 'long', 'double', 'char']);
const POINTER_NAMES = new Set(['i', 'j', 'k', 'low', 'high', 'mid', 'left', 'right', 'lo', 'hi', 'start', 'end', 'l', 'r', 'p', 'idx', 'index', 'pos', 'cur', 'curr', 'prev']);
const FIELD_POINTERS = new Set(['top', 'front', 'rear', 'head', 'tail', 'back']);
const ROOT_NAMES = ['head', 'root', 'first', 'front', 'top', 'start'];
const LABEL_FIELDS = ['val', 'value', 'data', 'key', 'item', 'element', 'elem', 'id', 'name', 'num', 'number', 'info', 'x', 'label'];

export interface SceneFrame {
  scopes: Map<string, Var>[];
  thisObj: JObj | null;
  /** Method name, used to tell apart variables with the same name in different methods. */
  name?: string;
}

export interface SceneSource {
  frames: SceneFrame[];
  statics: Map<string, Var>;
  indexNames: Set<string>;
  arrAccess: { arr: JArr; i: number; w: boolean }[];
  collAccess: { c: JBuiltin; i: number; w: boolean }[];
  keyAccess: { c: JBuiltin; key: Val }[];
  equalsKey(a: Val, b: Val): boolean;
}

/** What the scene remembers from step to step so the picture stays stable. */
export interface SceneMemory {
  primary: JArr | null;
  primaryName: string;
  order: Map<string, number>;
  /** The last picture that had something in it, kept on screen after the variables go out of scope. */
  lastVisuals: LiveVisual[];
}

export const newSceneMemory = (): SceneMemory => ({ primary: null, primaryName: 'array', order: new Map(), lastVisuals: [] });

interface Ref {
  name: string;
  val: Val | undefined;
  declared: string;
  /** Name of the method this variable belongs to when it is not the running one (a caller's variable). */
  origin?: string;
}

interface Candidate {
  visual: LiveVisual;
  touched: boolean;
}

function label(v: Val | undefined): string {
  if (!v) return '?';
  if (v.v === null) return 'null';
  switch (v.t) {
    case 'String': return v.v;
    case 'char': return String.fromCharCode(v.v);
    case 'double': return fmtDouble(v.v);
    case 'lambda': return 'λ';
    default:
      if (isArrT(v.t)) return show(v, 3);
      if (typeof v.v === 'object' && v.v.kind === 'obj') return `${v.v.cls.name}#${v.v.id}`;
      if (typeof v.v === 'object' && v.v.kind === 'coll') return `${v.t}#${v.v.id}`;
      return show(v, 3);
  }
}

const asInfo = (o: JObj): ClassInfo => o.cls as ClassInfo;

/** Instance field names of a class (parents first). */
function allFields(ci: ClassInfo): { name: string; type: string }[] {
  const chain: ClassInfo[] = [];
  for (let k: ClassInfo | null = ci; k; k = k.parent) chain.unshift(k);
  return chain.flatMap((k) => k.instFields.map((f) => ({ name: f.name, type: f.type })));
}

/** Fields whose type is the class itself (or one of its parents): the links of a linked structure. */
function selfFields(ci: ClassInfo): string[] {
  const names = new Set<string>();
  for (let k: ClassInfo | null = ci; k; k = k.parent) names.add(k.name);
  return allFields(ci).filter((f) => names.has(f.type)).map((f) => f.name);
}

const isObj = (v: Val | undefined): v is Val & { v: JObj } => !!v && v.v !== null && typeof v.v === 'object' && v.v.kind === 'obj';
const isColl = (v: Val | undefined): v is Val & { v: JBuiltin } => !!v && v.v !== null && typeof v.v === 'object' && v.v.kind === 'coll';

function fieldObj(o: JObj, f: string): JObj | null {
  const v = o.fields.get(f)?.val;
  return isObj(v) ? v.v : null;
}

/** The text shown inside a node: the value it stores. Looks at the real value, so generic fields (T data) work too. */
function nodeLabel(o: JObj): string {
  const filled = [...o.fields.entries()].filter(([, f]) => f.val && f.val.v !== null && f.val.v !== undefined) as [string, Var & { val: Val }][];
  const simple = filled.filter(([, f]) => ['int', 'long', 'double', 'char', 'boolean', 'String'].includes(f.val.t));
  const named = (list: typeof filled): [string, Var & { val: Val }] | undefined => list.find(([n]) => LABEL_FIELDS.includes(n));
  const pick = named(simple) ?? simple[0] ?? named(filled) ?? filled[0];
  return pick ? label(pick[1].val) : '●';
}

function collectRefs(src: SceneSource): Ref[] {
  const out: Ref[] = [];
  const seen = new Set<unknown>();
  let origin: string | undefined;
  const add = (name: string, val: Val | undefined, declared: string): void => {
    if (val && val.v !== null && typeof val.v === 'object') {
      if (seen.has(val.v)) return;
      seen.add(val.v);
    }
    out.push({ name, val, declared, origin });
  };
  const addFrame = (fr: SceneFrame): void => {
    for (const sc of fr.scopes) for (const [n, v] of sc) add(n, v.val, v.t);
    if (fr.thisObj) for (const [n, f] of fr.thisObj.fields) add(n, f.val, f.t);
  };
  const cur = src.frames[src.frames.length - 1];
  addFrame(cur);
  for (const [n, v] of src.statics) add(n, v.val, v.t);
  for (let i = src.frames.length - 2; i >= 0; i--) {
    origin = src.frames[i].name ?? 'caller';
    addFrame(src.frames[i]);
  }
  origin = undefined;
  // Wrapper objects (a LinkedList class that holds `head`): look one level inside.
  const inner: Ref[] = [];
  for (const r of out) {
    if (isObj(r.val) && selfFields(asInfo(r.val.v)).length === 0) {
      for (const [fn, f] of r.val.v.fields) {
        if (f.val && f.val.v !== null && typeof f.val.v === 'object' && !seen.has(f.val.v)) {
          seen.add(f.val.v);
          inner.push({ name: `${r.name}.${fn}`, val: f.val, declared: f.t });
        } else if (f.val && f.val.v === null) inner.push({ name: `${r.name}.${fn}`, val: f.val, declared: f.t });
      }
    }
  }
  return [...out, ...inner];
}

// ---------- arrays ----------

function arrayVisual(
  src: SceneSource,
  arr: JArr,
  name: string,
  isPrimary: boolean,
  refs: Ref[],
  cur: SceneFrame,
): LiveVisual {
  const n = arr.data.length;
  const marks: Record<number, Mark> = {};
  for (const a of src.arrAccess) if (a.arr === arr) marks[a.i] = a.w ? 'swap' : marks[a.i] === 'swap' ? 'swap' : 'compare';
  const pointers: { label: string; index: number }[] = [];
  if (isPrimary) {
    const add = (vn: string, v: Var): void => {
      if (pointers.length >= 5 || !v.val) return;
      const x = v.val;
      if ((x.t === 'int' || x.t === 'long') && x.v >= 0 && x.v < n && (src.indexNames.has(vn) || POINTER_NAMES.has(vn))) pointers.push({ label: vn, index: x.v });
    };
    for (const sc of cur.scopes) for (const [vn, v] of sc) add(vn, v);
    const owner = refs.find((r) => isObj(r.val) && [...r.val.v.fields.values()].some((f) => f.val && f.val.v === arr));
    const holder = owner && isObj(owner.val) ? owner.val.v : cur.thisObj;
    if (holder) {
      for (const [fn, f] of holder.fields) {
        if (pointers.length < 6 && f.val && f.val.t === 'int' && FIELD_POINTERS.has(fn) && f.val.v >= 0 && f.val.v < n) pointers.push({ label: fn, index: f.val.v });
      }
    }
  }
  const state: ArrayState = {
    kind: 'array',
    items: arr.data.map((x, i) => ({
      id: i,
      v: Number(x),
      label: arr.elem === 'char' ? String.fromCharCode(x) : arr.elem === 'double' ? fmtDouble(x) : undefined,
    })),
    marks,
    pointers,
  };
  return { id: `arr${arr.id}:${n}`, title: `${name}[ ]`, state };
}

// ---------- collections ----------

function seqVisual(src: SceneSource, c: JList, name: string, declared: string): LiveVisual {
  let mode: SeqState['mode'] = 'list';
  if (c.cls === 'Stack') mode = 'stack';
  else if (declared === 'Queue') mode = 'queue';
  else if (declared === 'Deque' || c.cls === 'ArrayDeque') mode = 'deque';
  const hl: Record<number, 'read' | 'write'> = {};
  for (const a of src.collAccess) if (a.c === c) hl[a.i] = a.w ? 'write' : hl[a.i] === 'write' ? 'write' : 'read';
  const state: SeqState = { kind: 'seq', mode, cells: c.items.slice(0, DRAW_MAX).map(label), hl, total: c.items.length };
  return { id: `c${c.id}`, title: `${name} (${c.cls})`, state };
}

function heapVisual(c: JPQ, name: string): LiveVisual {
  const n = c.items.length;
  const nodes: TreeNodeState[] = c.items.slice(0, NODE_MAX).map((x, i) => ({
    id: i + 1,
    label: label(x),
    left: 2 * i + 1 < Math.min(n, NODE_MAX) ? 2 * i + 2 : null,
    right: 2 * i + 2 < Math.min(n, NODE_MAX) ? 2 * i + 3 : null,
  }));
  const state: TreeState = { kind: 'tree', nodes, roots: n > 0 ? [1] : [], pointers: {}, hl: [] };
  return { id: `c${c.id}`, title: `${name} (PriorityQueue, stored as a heap)`, state };
}

function mapVisual(src: SceneSource, m: JMapC, name: string): LiveVisual {
  const es = m.map.entries();
  const key = src.keyAccess.filter((k) => k.c === m).map((k) => k.key)[0];
  let hl: number | null = null;
  if (key) hl = es.findIndex((e) => src.equalsKey(e.key, key));
  const state: MapState = {
    kind: 'map',
    mode: m.map.mode,
    isSet: m.isSet,
    entries: es.slice(0, 30).map((e) => ({
      key: label(e.key),
      value: m.isSet ? '' : label(e.value),
      bucket: m.map.mode === 'hash' ? m.map.bucketOf(e) : -1,
    })),
    hl: hl !== null && hl >= 0 && hl < 30 ? hl : null,
    size: m.map.size,
    cap: m.map.cap,
  };
  return { id: `c${m.id}`, title: `${name} (${m.cls})`, state };
}

// ---------- linked lists and trees made of the student's own classes ----------

interface Shape {
  cls: string;
  mode: 'list' | 'tree';
  links: string[];
}

function shapeOf(ci: ClassInfo): Shape | null {
  const names = selfFields(ci);
  if (names.length === 0) return null;
  if (names.length === 1) return { cls: ci.name, mode: 'list', links: [names[0]] };
  if (names.includes('next')) return { cls: ci.name, mode: 'list', links: ['next'] };
  const left = names.find((n) => /left|^l$|^lc$/i.test(n)) ?? names[0];
  const right = names.find((n) => /right|^r$|^rc$/i.test(n) && n !== left) ?? names.find((n) => n !== left)!;
  return { cls: ci.name, mode: 'tree', links: [left, right] };
}

function reach(o: JObj, links: string[]): Set<JObj> {
  const seen = new Set<JObj>();
  const stack = [o];
  while (stack.length && seen.size < 500) {
    const x = stack.pop()!;
    if (seen.has(x)) continue;
    seen.add(x);
    for (const l of links) {
      const n = fieldObj(x, l);
      if (n) stack.push(n);
    }
  }
  return seen;
}

function structureVisuals(refs: Ref[]): LiveVisual[] {
  const out: LiveVisual[] = [];
  const classes = new Map<string, { shape: Shape; refs: Ref[] }>();
  const classOfDeclared = new Map<string, ClassInfo>();
  for (const r of refs) {
    if (isObj(r.val)) {
      const ci = asInfo(r.val.v);
      const shape = shapeOf(ci);
      if (!shape) continue;
      classOfDeclared.set(ci.name, ci);
      const e = classes.get(shape.cls) ?? { shape, refs: [] };
      e.refs.push(r);
      classes.set(shape.cls, e);
    }
  }
  // Variables that are null right now but declared with a node class: show an empty structure.
  for (const r of refs) {
    if (r.val && r.val.v === null && !classes.has(r.declared)) {
      for (const ci of nodeClassHints) if (ci.name === r.declared) {
        const shape = shapeOf(ci);
        if (shape) classes.set(shape.cls, { shape, refs: [r] });
      }
    }
  }
  for (const { shape, refs: rs } of classes.values()) {
    const objRefs = rs.filter((r) => isObj(r.val));
    const nullNames = refs.filter((r) => r.val && r.val.v === null && r.declared === shape.cls).map((r) => r.name);
    const reached = new Map<JObj, Set<JObj>>();
    for (const r of objRefs) reached.set((r.val as Val & { v: JObj }).v, reach((r.val as Val & { v: JObj }).v, shape.links));
    const objs = [...reached.keys()];
    const outer = objs.filter((o) => !objs.some((p) => p !== o && reached.get(p)!.has(o)));
    const nameOf = (o: JObj): string => objRefs.find((r) => (r.val as Val & { v: JObj }).v === o)?.name ?? '';
    const base = (n: string): string => n.replace(/^.*\./, '');
    const primary = outer.find((o) => ROOT_NAMES.includes(base(nameOf(o)))) ?? outer[0];
    const floating = outer.filter((o) => o !== primary);
    const rootName = primary ? base(nameOf(primary)) : base(nullNames.find((n) => ROOT_NAMES.includes(base(n))) ?? nullNames[0] ?? 'head');

    const drawn: JObj[] = [];
    const inDrawn = new Set<JObj>();
    const addFrom = (o: JObj): JObj[] => {
      const chain: JObj[] = [];
      const stack = [o];
      while (stack.length && drawn.length < NODE_MAX) {
        const x = stack.pop()!;
        if (inDrawn.has(x)) continue;
        inDrawn.add(x);
        drawn.push(x);
        chain.push(x);
        // push right first so the left child is visited first
        for (const l of [...shape.links].reverse()) {
          const n = fieldObj(x, l);
          if (n) stack.push(n);
        }
      }
      return chain;
    };
    const mainChain = primary ? addFrom(primary) : [];
    const floatChains = floating.map((f) => addFrom(f));
    const ptrs: Record<string, number | null> = {};
    for (const r of rs.concat(refs.filter((x) => x.val && x.val.v === null && x.declared === shape.cls))) {
      let nm = base(r.name);
      // In a list the first box already stands for the root variable. In a tree the root gets a tag like any other node.
      if (shape.mode === 'list' && nm === rootName && primary && (r.val as Val).v === primary) continue;
      const target = isObj(r.val) && inDrawn.has(r.val.v) ? r.val.v.id : null;
      // The same name in a method that called this one: say where it belongs, e.g. "root (main)".
      if (nm in ptrs && ptrs[nm] !== target) nm = `${nm} (${r.origin ?? 'here'})`;
      if (nm in ptrs) continue;
      ptrs[nm] = target;
    }
    if (!primary && !(rootName in ptrs)) ptrs[rootName] = null;

    if (shape.mode === 'list') {
      const nextF = shape.links[0];
      let slot = 0;
      const nodes: ListNodeState[] = [];
      const mk = (o: JObj, s: number): ListNodeState => {
        const nx = fieldObj(o, nextF);
        const lab = nodeLabel(o);
        const num = Number(lab);
        return { id: o.id, v: Number.isFinite(num) ? num : 0, label: lab, next: nx && inDrawn.has(nx) ? nx.id : null, slot: s, removed: false };
      };
      mainChain.forEach((o, i) => nodes.push(mk(o, i)));
      for (const ch of floatChains) for (const o of ch) nodes.push(mk(o, slot++));
      const state: ListState = {
        kind: 'list', nodes, head: primary ? primary.id : null, pointers: ptrs, found: null, headLabel: rootName,
      };
      out.push({ id: `list:${shape.cls}`, title: `${rootName} (linked list of ${shape.cls})`, state });
    } else {
      const [lf, rf] = shape.links;
      const mk = (o: JObj): TreeNodeState => {
        const l = fieldObj(o, lf);
        const r = fieldObj(o, rf);
        return { id: o.id, label: nodeLabel(o), left: l && inDrawn.has(l) ? l.id : null, right: r && inDrawn.has(r) ? r.id : null };
      };
      const state: TreeState = {
        kind: 'tree',
        nodes: drawn.map(mk),
        roots: [...(primary ? [primary.id] : []), ...floating.map((f) => f.id)],
        pointers: ptrs,
        hl: [],
      };
      out.push({ id: `tree:${shape.cls}`, title: `${rootName} (binary tree of ${shape.cls})`, state });
    }
  }
  return out;
}

/** Node classes declared by the program, used to draw an empty list or tree while the variable is still null. */
let nodeClassHints: ClassInfo[] = [];
export function setNodeClassHints(list: ClassInfo[]): void {
  nodeClassHints = list;
}

// ---------- putting it together ----------

export function buildScene(src: SceneSource, mem: SceneMemory): { visuals: LiveVisual[]; message: string } {
  const refs = collectRefs(src);
  const cur = src.frames[src.frames.length - 1];
  const cands: Candidate[] = [];
  let message = '';

  // arrays (also the ones stored inside objects such as a stack's data[])
  const arrs: { name: string; arr: JArr }[] = [];
  const addArr = (name: string, v: Val | undefined): void => {
    if (v && isArrT(v.t) && v.v && DRAWABLE.has(elemOf(v.t)) && !arrs.some((a) => a.arr === v.v)) arrs.push({ name, arr: v.v as JArr });
  };
  for (const r of refs) {
    addArr(r.name, r.val);
    if (isObj(r.val)) for (const [fn, f] of r.val.v.fields) addArr(`${r.name}.${fn}`, f.val);
  }
  let primary: JArr | null = mem.primary && arrs.some((a) => a.arr === mem.primary) ? mem.primary : (arrs[0]?.arr ?? mem.primary);
  mem.primary = primary;
  const primaryEntry = arrs.find((a) => a.arr === primary);
  if (primaryEntry) mem.primaryName = primaryEntry.name;
  if (primary && primaryEntry) {
    if (primary.data.length === 0 || primary.data.length > DRAW_MAX) {
      message = primary.data.length === 0 ? `The array \`${primaryEntry.name}\` is empty.` : `The array \`${primaryEntry.name}\` has ${primary.data.length} items, which is too many to draw clearly. Its values are in the Variables panel.`;
      primary = null;
    } else {
      cands.push({ visual: arrayVisual(src, primary, primaryEntry.name, true, refs, cur), touched: src.arrAccess.some((a) => a.arr === primary) });
    }
  }
  const second = [...arrs].reverse().find((a) => a.arr !== mem.primary && a.arr.data.length > 0 && a.arr.data.length <= DRAW_MAX);
  if (second) cands.push({ visual: arrayVisual(src, second.arr, second.name, false, refs, cur), touched: src.arrAccess.some((a) => a.arr === second.arr) });

  // collections
  for (const r of refs) {
    if (!isColl(r.val)) continue;
    const c = r.val.v;
    const touched = src.collAccess.some((a) => a.c === c) || src.keyAccess.some((k) => k.c === c);
    const nm = r.name.replace(/^.*\./, '');
    if (isListC(c)) cands.push({ visual: seqVisual(src, c, nm, r.declared), touched });
    else if (c.cls === 'PriorityQueue') cands.push({ visual: heapVisual(c as JPQ, nm), touched });
    else if (isMapC(c)) cands.push({ visual: mapVisual(src, c, nm), touched });
  }
  for (const v of structureVisuals(refs)) cands.push({ visual: v, touched: false });

  for (const c of cands) if (!mem.order.has(c.visual.id)) mem.order.set(c.visual.id, mem.order.size);
  let chosen = cands;
  if (cands.length > 3) {
    chosen = [...cands].sort((a, b) => Number(b.touched) - Number(a.touched) || mem.order.get(a.visual.id)! - mem.order.get(b.visual.id)!).slice(0, 3);
  }
  chosen = [...chosen].sort((a, b) => mem.order.get(a.visual.id)! - mem.order.get(b.visual.id)!);
  const visuals = chosen.map((c) => c.visual);
  // When the program ends, its variables go out of scope. Keep showing the last picture instead of an empty stage.
  if (visuals.length === 0 && !message && mem.lastVisuals.length > 0 && src.frames.length === 1) return { visuals: mem.lastVisuals, message };
  if (visuals.length > 0) mem.lastVisuals = visuals;
  return { visuals, message };
}
