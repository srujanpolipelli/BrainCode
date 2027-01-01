import { compileFail, throwJava } from './errors';
import { BOXED, B, C, D, I, LNG, NULL, NUMERIC, PRIMITIVES, S, isArrT, str, type Val } from './values';

export const isNum = (t: string): boolean => NUMERIC.has(t);

/** The interpreter fills these in so that conversions can look at class hierarchies. */
export const typeHooks: {
  /** Is a value of runtime type `from` acceptable where `to` is expected? (class and library types only) */
  isSubtype: (from: string, to: string) => boolean;
  /** Type parameters like T behave like Object. */
  isAny: (t: string) => boolean;
} = {
  isSubtype: (from, to) => from === to,
  isAny: (t) => t === 'Object',
};

function promote(a: string, b: string): 'int' | 'long' | 'double' {
  if (a === 'double' || b === 'double') return 'double';
  if (a === 'long' || b === 'long') return 'long';
  return 'int';
}

const big = (x: number): bigint => BigInt(Math.trunc(x));
const wrap64 = (x: bigint): number => Number(BigInt.asIntN(64, x));

/** Arithmetic, bitwise and string-concatenation operators with Java's rules (int wraps at 32 bits). */
export function arith(op: string, a: Val, b: Val): Val {
  if (op === '+' && (a.t === 'String' || b.t === 'String')) return S(str(a) + str(b));
  if (a.t === 'boolean' && b.t === 'boolean') {
    if (op === '&') return B(a.v && b.v);
    if (op === '|') return B(a.v || b.v);
    if (op === '^') return B(a.v !== b.v);
  }
  if (a.t === 'null' || b.t === 'null') return throwJava('NullPointerException', 'Cannot unbox a null value (a variable of type Integer, Double ... holds null)');
  if (!isNum(a.t) || !isNum(b.t)) {
    return compileFail(`bad operand types for binary operator '${op}': ${a.t} and ${b.t}`);
  }
  const x: number = a.v;
  const y: number = b.v;
  if (op === '<<' || op === '>>' || op === '>>>') {
    if (a.t === 'double' || b.t === 'double') return compileFail(`bad operand types for binary operator '${op}'`);
    if (a.t === 'long') {
      const n = BigInt(y & 63);
      if (op === '<<') return LNG(wrap64(big(x) << n));
      if (op === '>>') return LNG(Number(big(x) >> n));
      return LNG(wrap64(BigInt.asUintN(64, big(x)) >> n));
    }
    if (op === '<<') return I(x << (y & 31));
    if (op === '>>') return I(x >> (y & 31));
    return I((x >>> (y & 31)) | 0);
  }
  const rt = promote(a.t, b.t);
  let r: number;
  switch (op) {
    case '+': r = x + y; break;
    case '-': r = x - y; break;
    case '*': r = rt === 'int' ? Math.imul(x, y) : x * y; break;
    case '/':
      if (rt !== 'double') {
        if (y === 0) throwJava('ArithmeticException', '/ by zero');
        r = Math.trunc(x / y);
      } else r = x / y;
      break;
    case '%':
      if (rt !== 'double' && y === 0) throwJava('ArithmeticException', '/ by zero');
      r = x % y;
      if (r === 0) r = 0; // no negative zero for integers
      break;
    case '&':
    case '|':
    case '^': {
      if (rt === 'double') return compileFail(`bad operand types for binary operator '${op}'`);
      if (rt === 'int') return I(op === '&' ? x & y : op === '|' ? x | y : x ^ y);
      const p = big(x);
      const q = big(y);
      return LNG(wrap64(op === '&' ? p & q : op === '|' ? p | q : p ^ q));
    }
    default:
      return compileFail(`unknown operator '${op}'`);
  }
  if (rt === 'int') return I(r);
  if (rt === 'long') return LNG(r);
  return D(r);
}

export function compare(op: string, a: Val, b: Val): boolean {
  if (isNum(a.t) && isNum(b.t)) {
    const x: number = a.v;
    const y: number = b.v;
    switch (op) {
      case '<': return x < y;
      case '>': return x > y;
      case '<=': return x <= y;
      case '>=': return x >= y;
      case '==': return x === y;
      case '!=': return x !== y;
    }
  }
  if (op === '==' || op === '!=') {
    let eq: boolean;
    if (a.t === 'null' || b.t === 'null') eq = a.v === null && b.v === null;
    else if (a.t === 'boolean' && b.t === 'boolean') eq = a.v === b.v;
    else if (a.t === 'String' && b.t === 'String') eq = a.v === b.v;
    else if (!PRIMITIVES.has(a.t) && !PRIMITIVES.has(b.t) && a.t !== 'String' && b.t !== 'String') eq = a.v === b.v;
    else return compileFail(`incomparable types: ${a.t} and ${b.t}`);
    return op === '==' ? eq : !eq;
  }
  if (a.t === 'null' || b.t === 'null') return throwJava('NullPointerException', 'Cannot unbox a null value');
  return compileFail(`bad operand types for binary operator '${op}': ${a.t} and ${b.t}`);
}

function castNumber(v: Val, t: string): Val {
  const x: number = v.v;
  switch (t) {
    case 'double':
      return D(x);
    case 'long':
      if (v.t === 'double') return LNG(Number.isNaN(x) ? 0 : Math.trunc(x));
      return LNG(x);
    case 'int':
      if (v.t === 'double') {
        if (Number.isNaN(x)) return I(0);
        if (x >= 2147483647) return I(2147483647);
        if (x <= -2147483648) return I(-2147483648);
        return I(Math.trunc(x));
      }
      return I(x);
    default:
      return C(v.t === 'double' ? castNumber(v, 'int').v : x);
  }
}

/** Explicit cast like (int) x or (Dog) animal. */
export function castTo(v: Val, t: string): Val {
  if (v.t === t) return v;
  const prim = BOXED[t] ?? (PRIMITIVES.has(t) ? t : null);
  if (prim && prim !== 'boolean' && isNum(prim)) {
    if (v.t === 'null') return BOXED[t] ? NULL : throwJava('NullPointerException', 'Cannot unbox a null value');
    if (isNum(v.t)) return castNumber(v, prim);
    if (v.t === 'boolean') return compileFail(`incompatible types: ${v.t} cannot be converted to ${t}`);
    return throwJava('ClassCastException', `class ${v.t === 'String' ? 'java.lang.String' : v.t} cannot be cast to class java.lang.${t}`);
  }
  if (prim === 'boolean') {
    if (v.t === 'boolean') return v;
    if (v.t === 'null' && BOXED[t]) return NULL;
    if (isNum(v.t)) return compileFail(`incompatible types: ${v.t} cannot be converted to ${t}`);
    return throwJava('ClassCastException', `class ${v.t} cannot be cast to class java.lang.${t}`);
  }
  if (v.t === 'null') return v;
  if (t === 'Object' || typeHooks.isAny(t)) return v;
  if (typeHooks.isSubtype(v.t, t)) return v;
  if (isNum(v.t) || v.t === 'boolean') return compileFail(`incompatible types: ${v.t} cannot be converted to ${t}`);
  return throwJava('ClassCastException', `class ${v.t} cannot be cast to class ${t}`);
}

/** Implicit conversion when assigning, passing an argument or returning. Rejects what Java's compiler would reject. */
export function assignConv(v: Val, t: string): Val {
  if (t === 'var' || v.t === t) return v;
  if (v.t === 'void') return compileFail("'void' type not allowed here");
  const boxedPrim = BOXED[t];
  if (boxedPrim) {
    if (v.t === 'null') return NULL;
    if (v.t === boxedPrim) return v;
    if (isNum(v.t) && isNum(boxedPrim) && v.t !== 'double') return castNumber(v, boxedPrim);
    return compileFail(`incompatible types: ${v.t} cannot be converted to ${t}`);
  }
  if (t === 'Object' || typeHooks.isAny(t)) return v;
  if (isArrT(t)) {
    if (v.t === 'null') return { t, v: null };
    return compileFail(`incompatible types: ${v.t} cannot be converted to ${t}`);
  }
  if (t === 'String') {
    if (v.t === 'null') return { t, v: null };
    return compileFail(`incompatible types: ${v.t} cannot be converted to ${t}`);
  }
  if (PRIMITIVES.has(t)) {
    if (v.t === 'null') return throwJava('NullPointerException', 'Cannot unbox a null value (it would be assigned to a primitive variable)');
    if (t === 'boolean' || !isNum(v.t)) return compileFail(`incompatible types: ${v.t} cannot be converted to ${t}`);
    switch (t) {
      case 'double':
        return D(v.v);
      case 'long':
        if (v.t === 'double') break;
        return LNG(v.v);
      case 'int':
        if (v.t === 'double' || v.t === 'long') break;
        return I(v.v);
      case 'char':
        if (v.t === 'int' && v.v >= 0 && v.v <= 0xffff) return C(v.v);
        break;
    }
    return compileFail(`incompatible types: possible lossy conversion from ${v.t} to ${t}. Use a cast, like (${t}) value, if you really want this.`);
  }
  // a class, interface or library type
  if (v.t === 'null') return NULL;
  if (typeHooks.isSubtype(v.t, t)) return v;
  return compileFail(`incompatible types: ${v.t} cannot be converted to ${t}`);
}

export function canAssign(from: string, to: string): boolean {
  if (from === to) return true;
  const bp = BOXED[to];
  if (bp) return from === 'null' || from === bp;
  if (to === 'Object' || typeHooks.isAny(to)) return true;
  if (from === 'null') return !PRIMITIVES.has(to);
  if (PRIMITIVES.has(to)) {
    if (!isNum(from) || !isNum(to)) return false;
    if (to === 'double') return true;
    if (to === 'long') return from === 'int' || from === 'char';
    if (to === 'int') return from === 'char';
    return false;
  }
  if (isArrT(to) || to === 'String' || isArrT(from) || PRIMITIVES.has(from)) return false;
  return typeHooks.isSubtype(from, to);
}
