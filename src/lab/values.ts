/** A Java array. `elem` is the element type, for example "int" or "int[]" (for a 2D array). */
export interface JArr {
  id: number;
  elem: string;
  data: any[];
}

/**
 * A typed Java value. `t` is the Java type: int, long, double, boolean, char, String, null, void,
 * "T[]" for arrays, or the class name (Node, ArrayList ...) for objects.
 */
export interface Val {
  t: string;
  v: any;
}

/** A variable or field. `t` is the declared type, `val` the current value (undefined until assigned). */
export interface Var {
  t: string;
  val: Val | undefined;
}

/** An instance of a class written by the user (or a built-in exception). */
export interface JObj {
  kind: 'obj';
  id: number;
  /** The ClassInfo of the object's real (runtime) class. */
  cls: { name: string };
  fields: Map<string, Var>;
  outer: JObj | null;
}

/** Any built-in object: ArrayList, HashMap, StringBuilder ... Extra data lives in subtypes. */
export interface JBuiltin {
  kind: 'coll';
  id: number;
  cls: string;
}

export const NULL: Val = { t: 'null', v: null };
export const VOID: Val = { t: 'void', v: undefined };
export const I = (v: number): Val => ({ t: 'int', v: v | 0 });
export const LNG = (v: number): Val => ({ t: 'long', v });
export const D = (v: number): Val => ({ t: 'double', v });
export const B = (v: boolean): Val => ({ t: 'boolean', v });
export const C = (v: number): Val => ({ t: 'char', v: v & 0xffff });
export const S = (v: string): Val => ({ t: 'String', v });

export const NUMERIC = new Set(['int', 'long', 'double', 'char']);
export const PRIMITIVES = new Set(['int', 'long', 'double', 'char', 'boolean']);
export const BOXED: Record<string, string> = { Integer: 'int', Long: 'long', Double: 'double', Character: 'char', Boolean: 'boolean' };
export const isArrT = (t: string): boolean => t.endsWith('[]');
export const elemOf = (t: string): string => t.slice(0, -2);

/** Hooks the interpreter installs so that plain value formatting can call user-written toString(). */
export const hooks: { str: ((v: Val) => string) | null } = { str: null };

export function defaultFor(t: string): any {
  switch (t) {
    case 'int':
    case 'long':
    case 'double':
    case 'char':
      return 0;
    case 'boolean':
      return false;
    default:
      return null;
  }
}

/** Java's text form of a double: 3.0, 0.5, 1.0E10, NaN. */
export function fmtDouble(x: number): string {
  if (Number.isNaN(x)) return 'NaN';
  if (!Number.isFinite(x)) return x > 0 ? 'Infinity' : '-Infinity';
  if (Object.is(x, -0)) return '-0.0';
  const a = Math.abs(x);
  if (a !== 0 && (a >= 1e7 || a < 1e-3)) {
    const [mant, exp] = x.toExponential().split('e');
    const m = mant.includes('.') ? mant : mant + '.0';
    return `${m}E${Number(exp)}`;
  }
  return Number.isInteger(x) ? x.toFixed(1) : String(x);
}

/** A stand-in for Java's identity hash code, shown as hex. */
export function identityHash(id: number): number {
  return (Math.imul(id, 0x9e3779b1) >>> 1) & 0x7fffffff;
}

/** What `String.valueOf` / string concatenation would produce. */
export function str(v: Val): string {
  switch (v.t) {
    case 'char':
      return String.fromCharCode(v.v);
    case 'double':
      return fmtDouble(v.v);
    case 'null':
      return 'null';
    case 'String':
      return v.v === null ? 'null' : v.v;
    case 'boolean':
    case 'int':
    case 'long':
      return String(v.v);
    default:
      if (isArrT(v.t)) {
        if (v.v === null) return 'null';
        const code = { int: 'I', long: 'J', double: 'D', char: 'C', boolean: 'Z', String: 'Ljava.lang.String;' }[elemOf(v.t)] ?? 'L';
        return `[${code}@${identityHash((v.v as JArr).id).toString(16)}`;
      }
      if (v.v === null) return 'null';
      return hooks.str ? hooks.str(v) : String(v.v);
  }
}

function showRef(v: Val): string {
  const o = v.v;
  if (o === null) return 'null';
  if (v.t === 'lambda') return 'λ';
  if (o.kind === 'obj') return `${o.cls.name}#${o.id}`;
  return `${v.t}#${o.id}`;
}

/** Compact text for the Variables panel and explanations: strings and chars get quotes, arrays and objects show their content. */
export function show(v: Val, maxItems = 8, depth = 0): string {
  switch (v.t) {
    case 'String':
      return v.v === null ? 'null' : JSON.stringify(v.v);
    case 'char':
      return `'${String.fromCharCode(v.v)}'`;
    case 'int':
    case 'long':
    case 'double':
    case 'boolean':
    case 'null':
      return str(v);
    default:
      if (isArrT(v.t)) {
        if (!v.v) return 'null';
        const a = v.v as JArr;
        const inner = isArrT(a.elem) ? 10 : 4; // rows of a 2D array are shown in full
        const items = a.data.slice(0, maxItems).map((x) => show(refVal(a.elem, x), inner, depth + 1));
        const more = a.data.length > maxItems ? `, … (${a.data.length} items)` : '';
        return `[${items.join(', ')}${more}]`;
      }
      if (v.v === null) return 'null';
      if (v.v.kind === 'obj') {
        const o = v.v as JObj;
        if (depth >= 1) return `${o.cls.name}#${o.id}`;
        const parts: string[] = [];
        for (const [n, f] of o.fields) {
          if (parts.length >= 4) {
            parts.push('…');
            break;
          }
          parts.push(`${n}=${f.val ? show(f.val, 3, depth + 1) : '?'}`);
        }
        return `${o.cls.name}#${o.id}${parts.length ? ' {' + parts.join(', ') + '}' : ''}`;
      }
      if (v.v.kind === 'coll' && depth === 0) {
        const text = hooks.str ? hooks.str(v) : showRef(v);
        return text.length > 70 ? `${v.t}#${v.v.id} ${text.slice(0, 66)}…` : `${v.t}#${v.v.id} ${text}`;
      }
      return showRef(v);
  }
}

/** Wraps a raw array element back into a typed value. */
export function refVal(elemType: string, raw: any): Val {
  if (raw === null || raw === undefined) return elemType === 'String' ? { t: 'String', v: null } : NULL;
  if (elemType in BOXED) return { t: BOXED[elemType], v: raw };
  if (PRIMITIVES.has(elemType) || elemType === 'String' || isArrT(elemType)) return { t: elemType, v: raw };
  if (raw.kind === 'obj') return { t: raw.cls.name, v: raw };
  if (raw.kind === 'coll') return { t: raw.cls, v: raw };
  return { t: elemType, v: raw };
}
