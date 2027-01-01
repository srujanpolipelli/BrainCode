import type { Host } from './builtins';
import { elementsOf, isListC, newList, newMapC, type JList, type JMapC } from './collections';
import { compileFail, throwJava } from './errors';
import { B, I, S, VOID, isArrT, refVal, type JArr, type JBuiltin, type Val } from './values';

const asColl = (v: Val, fn: string): JBuiltin => {
  if (v.v === null) return throwJava('NullPointerException', `The collection passed to ${fn} is null`);
  if (typeof v.v !== 'object' || v.v.kind !== 'coll') return compileFail(`${fn} needs a collection but got ${v.t}`);
  return v.v as JBuiltin;
};

const asList = (v: Val, fn: string): JList => {
  const c = asColl(v, fn);
  if (!isListC(c)) return compileFail(`${fn} needs a list but got ${v.t}`);
  return c;
};

const val = (c: JBuiltin): Val => ({ t: c.cls, v: c });

function cmpOf(h: Host, f: Val | undefined): (a: Val, b: Val) => number {
  return f && f.v !== null ? (a, b) => h.callFn(f, [a, b]).v : (a, b) => h.cmp(a, b);
}

/** Library classes that need the collections: Collections, List, Set, Map, Objects, Comparator, Thread. */
export function callStatic2(h: Host, cls: string, name: string, args: Val[]): Val | undefined {
  switch (cls) {
    case 'Collections': {
      switch (name) {
        case 'sort': {
          const l = asList(args[0], 'Collections.sort');
          if (l.immutable) return throwJava('UnsupportedOperationException', '');
          l.items.sort(cmpOf(h, args[1]));
          l.mod++;
          return VOID;
        }
        case 'reverse': {
          const l = asList(args[0], 'Collections.reverse');
          l.items.reverse();
          return VOID;
        }
        case 'shuffle': {
          const l = asList(args[0], 'Collections.shuffle');
          for (let i = l.items.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [l.items[i], l.items[j]] = [l.items[j], l.items[i]];
          }
          return VOID;
        }
        case 'swap': {
          const l = asList(args[0], 'Collections.swap');
          const i = args[1].v as number;
          const j = args[2].v as number;
          for (const k of [i, j]) if (k < 0 || k >= l.items.length) throwJava('IndexOutOfBoundsException', `Index ${k} out of bounds for length ${l.items.length}`);
          [l.items[i], l.items[j]] = [l.items[j], l.items[i]];
          return VOID;
        }
        case 'max':
        case 'min': {
          const items = elementsOf(asColl(args[0], `Collections.${name}`));
          if (items.length === 0) return throwJava('NoSuchElementException', '');
          const c = cmpOf(h, args[1]);
          return items.reduce((best, x) => ((name === 'max' ? c(x, best) > 0 : c(x, best) < 0) ? x : best));
        }
        case 'frequency': return I(elementsOf(asColl(args[0], 'Collections.frequency')).filter((x) => h.equals(x, args[1])).length);
        case 'unmodifiableList':
        case 'unmodifiableCollection': return val(newList(h, 'ImmutableList', [...asList(args[0], 'Collections.unmodifiableList').items], true));
        case 'emptyList': return val(newList(h, 'ImmutableList', [], true));
        case 'singletonList': return val(newList(h, 'ImmutableList', [args[0]], true));
        case 'nCopies': return val(newList(h, 'ImmutableList', Array(args[0].v as number).fill(args[1]), true));
        case 'reverseOrder': {
          const f = args[0];
          return h.makeNative((a) => ({ t: 'int', v: f ? h.callFn(f, [a[1], a[0]]).v : h.cmp(a[1], a[0]) }));
        }
        case 'binarySearch': {
          const l = asList(args[0], 'Collections.binarySearch');
          const c = cmpOf(h, args[2]);
          let lo = 0;
          let hi = l.items.length - 1;
          while (lo <= hi) {
            const mid = (lo + hi) >>> 1;
            const r = c(l.items[mid], args[1]);
            if (r < 0) lo = mid + 1;
            else if (r > 0) hi = mid - 1;
            else return I(mid);
          }
          return I(-(lo + 1));
        }
        case 'addAll': {
          const c = asColl(args[0], 'Collections.addAll');
          for (const x of args.slice(1)) h.callMethod(val(c), 'add', [x]);
          return B(args.length > 1);
        }
        default: return undefined;
      }
    }
    case 'List': {
      if (name === 'of') return val(newList(h, 'ImmutableList', [...args], true));
      if (name === 'copyOf') return val(newList(h, 'ImmutableList', elementsOf(asColl(args[0], 'List.copyOf')), true));
      return undefined;
    }
    case 'Set': {
      if (name === 'of' || name === 'copyOf') {
        const s: JMapC = newMapC(h, 'LinkedHashSet');
        const items = name === 'of' ? args : elementsOf(asColl(args[0], 'Set.copyOf'));
        for (const x of items) s.map.put(x, B(true));
        return val(s);
      }
      return undefined;
    }
    case 'Map': {
      if (name === 'of') {
        const m: JMapC = newMapC(h, 'LinkedHashMap');
        for (let i = 0; i + 1 < args.length; i += 2) m.map.put(args[i], args[i + 1]);
        return val(m);
      }
      if (name === 'entry') return val({ kind: 'coll', id: h.newId(), cls: 'Entry', key: args[0], value: args[1], owner: null } as JBuiltin);
      return undefined;
    }
    case 'Arrays': {
      if (name === 'asList') {
        if (args.length === 1 && isArrT(args[0].t) && args[0].v && !['int', 'long', 'double', 'char', 'boolean'].includes((args[0].v as JArr).elem)) {
          const a = args[0].v as JArr;
          return val(newList(h, 'ArrayList', a.data.map((x) => refVal(a.elem, x))));
        }
        return val(newList(h, 'ArrayList', [...args]));
      }
      if (name === 'sort' && args.length === 2 && args[1].t !== 'int') {
        const a = args[0].v as JArr;
        const c = cmpOf(h, args[1]);
        const sorted = a.data.map((x) => refVal(a.elem, x)).sort(c);
        sorted.forEach((x, i) => {
          a.data[i] = x.v;
          h.touch(a, i, true);
        });
        return VOID;
      }
      return undefined;
    }
    case 'Objects': {
      switch (name) {
        case 'equals': return B(h.equals(args[0], args[1]));
        case 'hash': return I(args.reduce((r, x) => (Math.imul(31, r) + h.hash(x)) | 0, 1));
        case 'hashCode': return I(args[0].v === null ? 0 : h.hash(args[0]));
        case 'toString': return S(args[0].v === null && args[1] ? (args[1].v as string) : h.str(args[0]));
        case 'isNull': return B(args[0].v === null);
        case 'nonNull': return B(args[0].v !== null);
        case 'requireNonNull':
          if (args[0].v === null) return throwJava('NullPointerException', args[1] ? h.str(args[1]) : '');
          return args[0];
        case 'requireNonNullElse': return args[0].v === null ? args[1] : args[0];
        default: return undefined;
      }
    }
    case 'Comparator': {
      switch (name) {
        case 'naturalOrder': return h.makeNative((a) => ({ t: 'int', v: h.cmp(a[0], a[1]) }));
        case 'reverseOrder': return h.makeNative((a) => ({ t: 'int', v: h.cmp(a[1], a[0]) }));
        case 'comparingInt':
        case 'comparingDouble':
        case 'comparingLong':
        case 'comparing': {
          const f = args[0];
          const inner = args[1];
          return h.makeNative((a) => {
            const x = h.callFn(f, [a[0]]);
            const y = h.callFn(f, [a[1]]);
            return { t: 'int', v: inner ? h.callFn(inner, [x, y]).v : h.cmp(x, y) };
          });
        }
        default: return undefined;
      }
    }
    case 'Thread':
      if (name === 'sleep') return VOID;
      return undefined;
    default:
      return undefined;
  }
}

/** Methods you can call on a lambda or comparator value besides calling it. */
export function lambdaExtra(h: Host, f: Val, name: string, args: Val[]): Val | undefined {
  switch (name) {
    case 'reversed': return h.makeNative((a) => h.callFn(f, [a[1], a[0]]));
    case 'negate': return h.makeNative((a) => B(!h.callFn(f, a).v));
    case 'thenComparing':
    case 'thenComparingInt':
    case 'thenComparingDouble': {
      const g = args[0];
      return h.makeNative((a) => {
        const first = h.callFn(f, a).v as number;
        if (first !== 0) return I(first);
        // g is either a comparator (two arguments) or a key extractor (one argument)
        const asKey = h.arity(g) === 1;
        if (asKey) return I(h.cmp(h.callFn(g, [a[0]]), h.callFn(g, [a[1]])));
        return h.callFn(g, a);
      });
    }
    default: return undefined;
  }
}
