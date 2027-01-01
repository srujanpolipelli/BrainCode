import { elementsOf, type CollCtx } from './collections';
import { compileFail, throwJava, Stop } from './errors';
import { arith, castTo, isNum } from './ops';
import { B, C, D, I, LNG, S, VOID, fmtDouble, isArrT, str, type JArr, type Val } from './values';

/** What the library needs from the running interpreter. */
export interface Host extends CollCtx {
  newArr(elem: string, n: number): JArr;
  touch(a: JArr, i: number, write: boolean): void;
  /** Wraps a JavaScript function so Java code can call it like a lambda. */
  makeNative(fn: (args: Val[]) => Val): Val;
  /** Calls a method on a value (used by Collections.addAll). */
  callMethod(recv: Val, name: string, args: Val[]): Val;
  /** Number of parameters of a lambda or functional object. */
  arity(f: Val): number;
}

export const BUILTIN_CLASSES = new Set([
  'Math', 'Integer', 'Long', 'Double', 'Boolean', 'Character', 'String', 'Arrays', 'System', 'Collections', 'List', 'Set',
  'Map', 'Objects', 'Comparator', 'Thread',
]);

export function staticField(cls: string, name: string): Val | undefined {
  switch (`${cls}.${name}`) {
    case 'Integer.MAX_VALUE': return I(2147483647);
    case 'Integer.MIN_VALUE': return I(-2147483648);
    case 'Long.MAX_VALUE': return LNG(9223372036854775807);
    case 'Long.MIN_VALUE': return LNG(-9223372036854775808);
    case 'Double.MAX_VALUE': return D(Number.MAX_VALUE);
    case 'Double.MIN_VALUE': return D(5e-324);
    case 'Double.POSITIVE_INFINITY': return D(Infinity);
    case 'Double.NEGATIVE_INFINITY': return D(-Infinity);
    case 'Double.NaN': return D(NaN);
    case 'System.in': return { t: 'InputStream', v: { kind: 'coll', id: 0, cls: 'InputStream' } };
    case 'Math.PI': return D(Math.PI);
    case 'Math.E': return D(Math.E);
    default: return undefined;
  }
}

const num = (v: Val, what: string): number => {
  if (!isNum(v.t)) return compileFail(`incompatible types: ${v.t} cannot be converted to ${what}`);
  return v.v;
};

const arrArg = (v: Val, fn: string): JArr => {
  if (!isArrT(v.t)) return compileFail(`${fn} needs an array but got ${v.t}`);
  if (v.v === null) return throwJava('NullPointerException', `The array passed to ${fn} is null`);
  return v.v as JArr;
};

const need = (args: Val[], n: number, name: string): void => {
  if (args.length !== n) compileFail(`method ${name} cannot be applied to ${args.length} argument(s)`);
};

function elemText(elem: string, x: any): string {
  switch (elem) {
    case 'char': return String.fromCharCode(x);
    case 'double': return fmtDouble(x);
    case 'String': return x === null ? 'null' : x;
    default: return isArrT(elem) ? (x === null ? 'null' : str({ t: elem, v: x })) : String(x);
  }
}

function arrayText(a: JArr): string {
  return `[${a.data.map((x) => elemText(a.elem, x)).join(', ')}]`;
}

function deepText(a: JArr): string {
  return `[${a.data.map((x) => (isArrT(a.elem) && x !== null ? deepText(x as JArr) : elemText(a.elem, x))).join(', ')}]`;
}

/** printf / String.format with the common conversions: %d %s %f %c %b %x %n %% plus width, precision and - 0 + flags. */
export function javaFormat(fmt: string, args: Val[]): string {
  let next = 0;
  return fmt.replace(/%([-0+ ,#]*)(\d+)?(?:\.(\d+))?([a-zA-Z%])/g, (_m, flags: string, width: string | undefined, prec: string | undefined, conv: string) => {
    if (conv === '%') return '%';
    if (conv === 'n') return '\n';
    const a = args[next++];
    if (!a) return throwJava('MissingFormatArgumentException', `Format specifier '%${conv}'`);
    let body: string;
    switch (conv) {
      case 'd':
        if (a.t !== 'int' && a.t !== 'long' && a.t !== 'char') return throwJava('IllegalFormatConversionException', `d != java.lang.${a.t === 'double' ? 'Double' : a.t}`);
        body = String(a.v);
        if (flags.includes(',')) body = body.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
        if (flags.includes('+') && a.v >= 0) body = '+' + body;
        break;
      case 'f':
      case 'e': {
        if (!isNum(a.t) || a.t === 'char' || a.t === 'int' || a.t === 'long') {
          if (a.t !== 'double') return throwJava('IllegalFormatConversionException', `${conv} != java.lang.${a.t === 'int' ? 'Integer' : a.t}`);
        }
        const p = prec === undefined ? 6 : Number(prec);
        body = conv === 'f' ? a.v.toFixed(p) : a.v.toExponential(p).replace(/e([+-])(\d)$/, 'e$10$2');
        if (conv === 'f' && flags.includes(',')) body = body.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
        if (flags.includes('+') && a.v >= 0) body = '+' + body;
        break;
      }
      case 's':
      case 'S':
        body = str(a);
        if (prec !== undefined) body = body.slice(0, Number(prec));
        if (conv === 'S') body = body.toUpperCase();
        break;
      case 'c': body = a.t === 'char' ? String.fromCharCode(a.v) : String.fromCharCode(Number(a.v)); break;
      case 'b': body = String(a.v !== null && a.v !== false); break;
      case 'x': body = (a.v >>> 0).toString(16); break;
      case 'X': body = (a.v >>> 0).toString(16).toUpperCase(); break;
      default: return throwJava('UnknownFormatConversionException', `Conversion = '${conv}'`);
    }
    const w = width ? Number(width) : 0;
    if (body.length < w) {
      if (flags.includes('-')) body = body.padEnd(w);
      else if (flags.includes('0') && 'dfxX'.includes(conv)) {
        const sign = /^[+-]/.test(body) ? body[0] : '';
        body = sign + body.slice(sign.length).padStart(w - sign.length, '0');
      } else body = body.padStart(w);
    }
    return body;
  });
}

function parseIntStrict(s: string, radix = 10): number {
  const ok = radix === 10 ? /^[+-]?\d+$/.test(s) : s.length > 0 && !Number.isNaN(parseInt(s, radix));
  const n = ok ? parseInt(s, radix) : NaN;
  if (Number.isNaN(n) || n > 2147483647 || n < -2147483648) {
    return throwJava('NumberFormatException', `For input string: "${s}"${radix !== 10 ? ` under radix ${radix}` : ''}`);
  }
  return n;
}

const mathFn1: Record<string, (x: number) => number> = {
  sqrt: Math.sqrt, cbrt: Math.cbrt, floor: Math.floor, ceil: Math.ceil, log: Math.log, log10: Math.log10, exp: Math.exp,
  sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan,
  toRadians: (x) => (x / 180) * Math.PI, toDegrees: (x) => (x * 180) / Math.PI, signum: Math.sign,
  rint: (x) => { const r = Math.round(x); return Math.abs(x % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r; },
};

function callMath(name: string, args: Val[]): Val | undefined {
  if (name in mathFn1) {
    need(args, 1, `Math.${name}`);
    return D(mathFn1[name](num(args[0], 'double')));
  }
  switch (name) {
    case 'abs': {
      need(args, 1, 'Math.abs');
      const a = args[0];
      if (a.t === 'double') return D(Math.abs(a.v));
      if (a.t === 'long') return LNG(Math.abs(a.v));
      return I(Math.abs(num(a, 'int')));
    }
    case 'max':
    case 'min': {
      need(args, 2, `Math.${name}`);
      const [a, b] = args;
      num(a, 'number');
      num(b, 'number');
      const r = name === 'max' ? Math.max(a.v, b.v) : Math.min(a.v, b.v);
      if (a.t === 'double' || b.t === 'double') return D(r);
      if (a.t === 'long' || b.t === 'long') return LNG(r);
      return I(r);
    }
    case 'pow': need(args, 2, 'Math.pow'); return D(Math.pow(num(args[0], 'double'), num(args[1], 'double')));
    case 'atan2': need(args, 2, 'Math.atan2'); return D(Math.atan2(num(args[0], 'double'), num(args[1], 'double')));
    case 'hypot': need(args, 2, 'Math.hypot'); return D(Math.hypot(num(args[0], 'double'), num(args[1], 'double')));
    case 'random': return D(Math.random());
    case 'round': {
      need(args, 1, 'Math.round');
      return LNG(Math.floor(num(args[0], 'double') + 0.5));
    }
    case 'floorDiv':
    case 'floorMod': {
      need(args, 2, `Math.${name}`);
      const [a, b] = args;
      if (b.v === 0) return throwJava('ArithmeticException', '/ by zero');
      const q = Math.floor(a.v / b.v);
      const r = name === 'floorDiv' ? q : a.v - q * b.v;
      return a.t === 'long' || b.t === 'long' ? LNG(r) : I(r);
    }
    default: return undefined;
  }
}

function callCharacter(name: string, args: Val[]): Val | undefined {
  const c = args[0] ? String.fromCharCode(num(args[0], 'char')) : '';
  switch (name) {
    case 'isDigit': return B(/^[0-9]$/.test(c));
    case 'isLetter': return B(/^\p{L}$/u.test(c));
    case 'isLetterOrDigit': return B(/^[\p{L}0-9]$/u.test(c));
    case 'isUpperCase': return B(/^\p{Lu}$/u.test(c));
    case 'isLowerCase': return B(/^\p{Ll}$/u.test(c));
    case 'isWhitespace': return B(/^\s$/.test(c));
    case 'isAlphabetic': return B(/^\p{L}$/u.test(c));
    case 'toUpperCase': return args[0].t === 'int' ? I(c.toUpperCase().charCodeAt(0)) : C(c.toUpperCase().charCodeAt(0));
    case 'toLowerCase': return args[0].t === 'int' ? I(c.toLowerCase().charCodeAt(0)) : C(c.toLowerCase().charCodeAt(0));
    case 'getNumericValue': return I(/^[0-9]$/.test(c) ? Number(c) : /^[a-zA-Z]$/.test(c) ? parseInt(c, 36) : -1);
    case 'toString':
    case 'valueOf': return name === 'toString' ? S(c) : C(args[0].v);
    case 'compare': return I(args[0].v - args[1].v);
    default: return undefined;
  }
}

function callArrays(h: Host, name: string, args: Val[]): Val | undefined {
  switch (name) {
    case 'toString': {
      need(args, 1, 'Arrays.toString');
      return args[0].v === null ? S('null') : S(arrayText(arrArg(args[0], 'Arrays.toString')));
    }
    case 'deepToString': return S(deepText(arrArg(args[0], 'Arrays.deepToString')));
    case 'sort': {
      const a = arrArg(args[0], 'Arrays.sort');
      let from = 0;
      let to = a.data.length;
      if (args.length === 3) {
        from = args[1].v;
        to = args[2].v;
        if (from > to) return throwJava('IllegalArgumentException', `fromIndex(${from}) > toIndex(${to})`);
        if (from < 0 || to > a.data.length) return throwJava('ArrayIndexOutOfBoundsException', `Array index out of range: ${from < 0 ? from : to}`);
      } else if (args.length !== 1) return compileFail('Arrays.sort: this form is not supported yet');
      const part = a.data.slice(from, to);
      if (a.elem === 'String') part.sort((x, y) => (x < y ? -1 : x > y ? 1 : 0));
      else if (a.elem === 'int' || a.elem === 'long' || a.elem === 'double' || a.elem === 'char') part.sort((x, y) => x - y);
      else return compileFail(`Arrays.sort does not support ${a.elem}[] here`);
      part.forEach((x, k) => {
        a.data[from + k] = x;
        h.touch(a, from + k, true);
      });
      return VOID;
    }
    case 'fill': {
      const a = arrArg(args[0], 'Arrays.fill');
      const val = args[args.length - 1];
      const from = args.length === 4 ? args[1].v : 0;
      const to = args.length === 4 ? args[2].v : a.data.length;
      if (from < 0 || to > a.data.length) return throwJava('ArrayIndexOutOfBoundsException', `Array index out of range: ${from < 0 ? from : to}`);
      const cv = castTo(val, a.elem === 'String' || a.elem === 'boolean' ? val.t : a.elem);
      for (let k = from; k < to; k++) {
        a.data[k] = cv.v;
        h.touch(a, k, true);
      }
      return VOID;
    }
    case 'copyOf': {
      const a = arrArg(args[0], 'Arrays.copyOf');
      const n: number = args[1].v;
      if (n < 0) return throwJava('NegativeArraySizeException', String(n));
      const out = h.newArr(a.elem, n);
      for (let k = 0; k < Math.min(n, a.data.length); k++) out.data[k] = a.data[k];
      return { t: a.elem + '[]', v: out };
    }
    case 'copyOfRange': {
      const a = arrArg(args[0], 'Arrays.copyOfRange');
      const from: number = args[1].v;
      const to: number = args[2].v;
      if (from > to) return throwJava('IllegalArgumentException', `${from} > ${to}`);
      if (from < 0 || from > a.data.length) return throwJava('ArrayIndexOutOfBoundsException', `Array index out of range: ${from}`);
      const out = h.newArr(a.elem, to - from);
      for (let k = from; k < Math.min(to, a.data.length); k++) out.data[k - from] = a.data[k];
      return { t: a.elem + '[]', v: out };
    }
    case 'equals': {
      if (args[0].v === null || args[1].v === null) return B(args[0].v === args[1].v);
      const a = arrArg(args[0], 'Arrays.equals');
      const b = arrArg(args[1], 'Arrays.equals');
      return B(a.data.length === b.data.length && a.data.every((x, k) => x === b.data[k]));
    }
    case 'binarySearch': {
      const a = arrArg(args[0], 'Arrays.binarySearch');
      const key = args[1].v;
      let lo = 0;
      let hi = a.data.length - 1;
      while (lo <= hi) {
        const mid = (lo + hi) >>> 1;
        if (a.data[mid] < key) lo = mid + 1;
        else if (a.data[mid] > key) hi = mid - 1;
        else return I(mid);
      }
      return I(-(lo + 1));
    }
    default: return undefined;
  }
}

function callSystem(h: Host, name: string, args: Val[]): Val | undefined {
  switch (name) {
    case 'currentTimeMillis': return LNG(Date.now());
    case 'nanoTime': return LNG(Math.round(performance.now() * 1e6));
    case 'lineSeparator': return S('\n');
    case 'exit': throw new Stop('exit');
    case 'arraycopy': {
      need(args, 5, 'System.arraycopy');
      const src = arrArg(args[0], 'System.arraycopy');
      const dst = arrArg(args[2], 'System.arraycopy');
      const sp: number = args[1].v;
      const dp: number = args[3].v;
      const n: number = args[4].v;
      if (sp < 0 || dp < 0 || n < 0 || sp + n > src.data.length || dp + n > dst.data.length) {
        return throwJava('ArrayIndexOutOfBoundsException', `arraycopy: last ${sp + n > src.data.length ? 'source' : 'destination'} index ${sp + n > src.data.length ? sp + n : dp + n} out of bounds for length ${sp + n > src.data.length ? src.data.length : dst.data.length}`);
      }
      const tmp = src.data.slice(sp, sp + n);
      tmp.forEach((x, k) => {
        dst.data[dp + k] = x;
        h.touch(dst, dp + k, true);
      });
      return VOID;
    }
    default: return undefined;
  }
}

/** Static methods of the supported library classes. Returns undefined when the method does not exist. */
export function callStatic(h: Host, cls: string, name: string, args: Val[]): Val | undefined {
  switch (cls) {
    case 'Math': return callMath(name, args);
    case 'Character': return callCharacter(name, args);
    case 'Arrays': return callArrays(h, name, args);
    case 'System': return callSystem(h, name, args);
    case 'Integer':
    case 'Long':
      switch (name) {
        case 'parseInt':
        case 'parseLong':
        case 'valueOf': {
          if (args[0].t !== 'String') return cls === 'Integer' ? I(num(args[0], 'int')) : LNG(num(args[0], 'long'));
          if (args[0].v === null) return throwJava('NumberFormatException', 'Cannot parse null string');
          const n = parseIntStrict(args[0].v, args[1] ? args[1].v : 10);
          return cls === 'Integer' ? I(n) : LNG(n);
        }
        case 'toString': return S(args.length === 2 ? Number(args[0].v).toString(args[1].v) : str(args[0]));
        case 'max': case 'min': return callMath(name, args);
        case 'sum': return arith('+', args[0], args[1]);
        case 'compare': return I(Math.sign(args[0].v - args[1].v));
        case 'signum': return I(Math.sign(args[0].v));
        case 'toBinaryString': return S((args[0].v >>> 0).toString(2));
        case 'toHexString': return S((args[0].v >>> 0).toString(16));
        case 'toOctalString': return S((args[0].v >>> 0).toString(8));
        case 'bitCount': return I((args[0].v >>> 0).toString(2).replace(/0/g, '').length);
        default: return undefined;
      }
    case 'Double':
      switch (name) {
        case 'parseDouble':
        case 'valueOf': {
          if (args[0].t !== 'String') return D(num(args[0], 'double'));
          const t = String(args[0].v).trim();
          if (t === '' || Number.isNaN(Number(t))) return throwJava('NumberFormatException', t === '' ? 'empty String' : `For input string: "${args[0].v}"`);
          return D(Number(t));
        }
        case 'compare': return I(Math.sign(args[0].v - args[1].v));
        case 'isNaN': return B(Number.isNaN(args[0].v));
        case 'toString': return S(fmtDouble(args[0].v));
        case 'max': case 'min': return callMath(name, args);
        default: return undefined;
      }
    case 'Boolean':
      if (name === 'parseBoolean' || name === 'valueOf') return B(typeof args[0].v === 'string' ? args[0].v.toLowerCase() === 'true' : !!args[0].v);
      if (name === 'toString') return S(String(args[0].v));
      return undefined;
    case 'String':
      switch (name) {
        case 'valueOf':
        case 'copyValueOf':
          if (args[0].t === 'char[]' && args[0].v) return S((args[0].v as JArr).data.map((x) => String.fromCharCode(x)).join(''));
          return S(str(args[0]));
        case 'format': {
          if (args[0].t !== 'String') return compileFail('String.format needs a text pattern first');
          return S(javaFormat(args[0].v, args.slice(1)));
        }
        case 'join': {
          const sep = str(args[0]);
          const a1 = args[1];
          let rest: string[];
          if (args.length === 2 && isArrT(a1.t)) rest = (a1.v as JArr).data.map((x) => (x === null ? 'null' : String(x)));
          else if (args.length === 2 && a1.v !== null && typeof a1.v === 'object' && a1.v.kind === 'coll') rest = elementsOf(a1.v).map((x) => str(x));
          else rest = args.slice(1).map(str);
          return S(rest.join(sep));
        }
        default: return undefined;
      }
    default:
      return undefined;
  }
}

/** Methods you can call on a String value. */
export function callString(h: Host, s: string, name: string, args: Val[]): Val | undefined {
  const text = (v: Val): string => (v.t === 'char' ? String.fromCharCode(v.v) : str(v));
  switch (name) {
    case 'length': return I(s.length);
    case 'isEmpty': return B(s.length === 0);
    case 'isBlank': return B(s.trim().length === 0);
    case 'charAt': {
      const i: number = args[0].v;
      if (i < 0 || i >= s.length) return throwJava('StringIndexOutOfBoundsException', `Index ${i} out of bounds for length ${s.length}`);
      return C(s.charCodeAt(i));
    }
    case 'substring': {
      const b: number = args[0].v;
      const e: number = args.length > 1 ? args[1].v : s.length;
      if (b < 0 || e > s.length || b > e) return throwJava('StringIndexOutOfBoundsException', `begin ${b}, end ${e}, length ${s.length}`);
      return S(s.slice(b, e));
    }
    case 'indexOf': return I(s.indexOf(text(args[0]), args[1] ? args[1].v : 0));
    case 'lastIndexOf': return I(args[1] ? s.lastIndexOf(text(args[0]), args[1].v) : s.lastIndexOf(text(args[0])));
    case 'contains': return B(s.includes(str(args[0])));
    case 'startsWith': return B(s.startsWith(str(args[0]), args[1] ? args[1].v : 0));
    case 'endsWith': return B(s.endsWith(str(args[0])));
    case 'equals': return B(args[0].t === 'String' && args[0].v === s);
    case 'equalsIgnoreCase': return B(args[0].t === 'String' && args[0].v !== null && args[0].v.toLowerCase() === s.toLowerCase());
    case 'compareTo':
    case 'compareToIgnoreCase': {
      if (args[0].v === null) return throwJava('NullPointerException', 'Cannot compare to null');
      const a = name === 'compareTo' ? s : s.toLowerCase();
      const b = name === 'compareTo' ? (args[0].v as string) : (args[0].v as string).toLowerCase();
      const n = Math.min(a.length, b.length);
      for (let k = 0; k < n; k++) if (a.charCodeAt(k) !== b.charCodeAt(k)) return I(a.charCodeAt(k) - b.charCodeAt(k));
      return I(a.length - b.length);
    }
    case 'toUpperCase': return S(s.toUpperCase());
    case 'toLowerCase': return S(s.toLowerCase());
    case 'trim':
    case 'strip': return S(s.trim());
    case 'concat': return S(s + str(args[0]));
    case 'repeat': {
      if (args[0].v < 0) return throwJava('IllegalArgumentException', `count is negative: ${args[0].v}`);
      return S(s.repeat(args[0].v));
    }
    case 'replace': return S(s.split(text(args[0])).join(text(args[1])));
    case 'toCharArray': return { t: 'char[]', v: h.wrapArr('char', [...s].map((c) => c.charCodeAt(0))) };
    case 'hashCode': {
      let hsh = 0;
      for (let k = 0; k < s.length; k++) hsh = (Math.imul(31, hsh) + s.charCodeAt(k)) | 0;
      return I(hsh);
    }
    case 'matches': return B(new RegExp('^(?:' + str(args[0]) + ')$').test(s));
    case 'split': {
      const parts = s === '' ? [''] : s.split(new RegExp(str(args[0])));
      while (parts.length > 1 && parts[parts.length - 1] === '') parts.pop();
      return { t: 'String[]', v: h.wrapArr('String', parts) };
    }
    case 'format':
    case 'formatted': return S(javaFormat(s, args));
    case 'toString': return S(s);
    default: return undefined;
  }
}
