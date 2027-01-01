import type { BuildResult, LiveState, Step } from '../core/types';
import type { CatchClause, ClassDecl, CtorDecl, Expr, MethodDecl, Program, Stmt } from './ast';
import { BUILTIN_CLASSES, callStatic, callString, javaFormat, staticField, type Host } from './builtins';
import { callStatic2, lambdaExtra } from './builtins2';
import {
  EXCEPTIONS, FUNCTIONAL_TYPES, LIB_SUPERTYPES, LIB_TYPES, emptyClass, isSubclassOf, qualifiedName, type ClassInfo,
} from './classes';
import {
  callColl, collEquals, collHash, collToString, createColl, elementsOf, isListC, naturalCompare,
  type JList, type JMapC, type JPQ,
} from './collections';
import { JavaThrow, Stop, compileFail, throwJava } from './errors';
import { CompileError } from './lexer';
import { arith, assignConv, canAssign, castTo, compare, isNum, typeHooks } from './ops';
import { parseProgram } from './parser';
import { buildScene, newSceneMemory, setNodeClassHints, type SceneSource } from './scene';
import {
  B, BOXED, D, I, LNG, NULL, PRIMITIVES, S, VOID, defaultFor, elemOf, hooks, identityHash, isArrT, refVal, show, str,
  type JArr, type JBuiltin, type JObj, type Val, type Var,
} from './values';

const MAX_STEPS = 3000;
const MAX_OPS = 600_000;
const MAX_DEPTH = 500;
const MAX_OUTPUT = 20_000;
const CMP = new Set(['<', '>', '<=', '>=', '==', '!=']);
const UNSUPPORTED_TYPES: Record<string, string> = {
  Iterator: 'Iterators are not supported yet. Use a for-each loop.',
  Optional: '`Optional` is not supported yet.',
  Stream: 'Streams are not supported yet. Use a loop.',
  Thread: 'Threads are not supported.',
  LocalDate: 'Dates are not supported yet.',
  BigInteger: '`BigInteger` is not supported yet.',
  BigDecimal: '`BigDecimal` is not supported yet.',
  File: 'Files are not supported in the browser.',
  Class: '`Class` objects are not supported yet.',
};
const EXCEPTION_HELP: Record<string, string> = {
  ArrayIndexOutOfBoundsException: 'An array index was outside the valid range 0 to length - 1.',
  StringIndexOutOfBoundsException: 'A string position was outside the text.',
  IndexOutOfBoundsException: 'A list index was outside the valid range 0 to size - 1.',
  ArithmeticException: 'Whole-number division or remainder by zero is not allowed in Java.',
  NullPointerException: 'A variable that holds null (no object or array) was used as if it had a value.',
  StackOverflowError: 'A method kept calling itself without stopping (infinite or too deep recursion).',
  NumberFormatException: 'The text could not be turned into a number.',
  NegativeArraySizeException: 'An array cannot have a negative size.',
  ConcurrentModificationException: 'A collection was changed while a for-each loop was still walking through it.',
  EmptyStackException: 'You tried to pop or peek an empty stack.',
  NoSuchElementException: 'You asked for an element that is not there (the collection or input is empty).',
  ClassCastException: 'An object was cast to a type it does not belong to.',
  UnsupportedOperationException: 'This collection cannot be changed (for example one made with List.of).',
};

interface Frame {
  label: string;
  name: string;
  cls: ClassInfo | null;
  thisObj: JObj | null;
  ret: string;
  scopes: Map<string, Var>[];
}

interface JLambda {
  kind: 'lam';
  id: number;
  params: string[];
  body: Expr | Stmt | null;
  scopes: Map<string, Var>[];
  thisObj: JObj | null;
  cls: ClassInfo | null;
  native: ((a: Val[]) => Val) | null;
}

interface LValue {
  type: string;
  label: string;
  get(): Val;
  peek(): Val | undefined;
  set(v: Val): void;
}

type CallExpr = Extract<Expr, { k: 'call' }>;
type NewExpr = Extract<Expr, { k: 'new' }>;

const NORMAL = 0;
const BREAK = 1;
const CONTINUE = 2;
const RETURN = 3;

const val = (c: JBuiltin): Val => ({ t: c.cls, v: c });

class Interp implements Host, SceneSource {
  steps: Step[] = [];
  frames: Frame[] = [];
  classes = new Map<string, ClassInfo>();
  excClasses = new Map<string, ClassInfo>();
  statics = new Map<string, Var>();
  outLines: string[] = [];
  curOut = '';
  outSize = 0;
  arrAccess: { arr: JArr; i: number; w: boolean }[] = [];
  collAccess: { c: JBuiltin; i: number; w: boolean }[] = [];
  keyAccess: { c: JBuiltin; key: Val }[] = [];
  mem = newSceneMemory();
  ops = 0;
  idCounter = 0;
  quiet = 0;
  retVal: Val = VOID;
  curLine = 0;
  hint: string | null = null;
  lastWrite: { label: string; old?: Val; nw: Val; op: string; value: Expr } | null = null;
  lastCall: { text: string; val: Val } | null = null;

  constructor(
    private code: string,
    private prog: Program,
    private input: string,
  ) {
    hooks.str = (v) => this.objToString(v);
    typeHooks.isSubtype = (from, to) => this.isSubtype(from, to);
    typeHooks.isAny = (t) => this.prog.typeParams.has(t);
  }

  get indexNames(): Set<string> {
    return this.prog.indexNames;
  }

  // ---------- Host / CollCtx ----------
  newId(): number {
    return ++this.idCounter;
  }
  newArr(elem: string, n: number): JArr {
    return { id: this.newId(), elem, data: Array(n).fill(defaultFor(elem)) };
  }
  wrapArr(elem: string, data: any[]): JArr {
    return { id: this.newId(), elem, data };
  }
  touch(a: JArr, i: number, write: boolean): void {
    if (this.arrAccess.length < 60) this.arrAccess.push({ arr: a, i, w: write });
  }
  touchSeq(c: JBuiltin, i: number, write: boolean): void {
    if (this.collAccess.length < 60) this.collAccess.push({ c, i, w: write });
  }
  touchKey(c: JBuiltin, key: Val): void {
    if (this.keyAccess.length < 30) this.keyAccess.push({ c, key });
  }
  makeNative(fn: (a: Val[]) => Val): Val {
    const l: JLambda = { kind: 'lam', id: this.newId(), params: [], body: null, scopes: [], thisObj: null, cls: null, native: fn };
    return { t: 'lambda', v: l };
  }
  callMethod(recv: Val, name: string, args: Val[]): Val {
    return this.callOnValue(recv, name, args, null);
  }
  arity(f: Val): number {
    if (f.t === 'lambda') {
      const l = f.v as JLambda;
      return l.native ? 2 : l.params.length;
    }
    if (f.v && f.v.kind === 'obj') {
      const o = f.v as JObj;
      for (let k: ClassInfo | null = o.cls as ClassInfo; k; k = k.parent) {
        for (const ms of k.methods.values()) for (const m of ms) if (!m.isStatic && m.body) return m.params.length;
      }
    }
    return 1;
  }

  // ---------- helpers ----------
  get frame(): Frame {
    return this.frames[this.frames.length - 1];
  }

  src(e: { start: number; end: number }): string {
    const s = this.code.slice(e.start, e.end).replace(/\s+/g, ' ').trim();
    return s.length > 50 ? s.slice(0, 47) + '…' : s;
  }

  print(text: string, newline: boolean): void {
    this.outSize += text.length + 1;
    if (this.outSize > MAX_OUTPUT) throw new Stop('ops');
    this.curOut += text;
    if (newline) {
      this.outLines.push(this.curOut);
      this.curOut = '';
    }
  }

  // ---------- classes ----------
  private excClass(name: string): ClassInfo | null {
    const known = this.excClasses.get(name);
    if (known) return known;
    const def = EXCEPTIONS[name];
    if (!def) return null;
    const ci = emptyClass(name);
    ci.builtin = true;
    this.excClasses.set(name, ci);
    ci.parent = def[0] ? this.excClass(def[0]) : null;
    return ci;
  }

  private classNamed(name: string): ClassInfo | null {
    return this.classes.get(name) ?? this.excClass(name);
  }

  private setup(): void {
    const decls = this.prog.classes;
    for (const d of decls) {
      if (this.classes.has(d.name) || EXCEPTIONS[d.name]) throw new CompileError(`The class \`${d.name}\` is defined twice.`, d.line);
      const ci = emptyClass(d.name);
      ci.decl = d;
      ci.isInterface = d.kind === 'interface';
      ci.isAbstract = d.isAbstract;
      ci.isStatic = d.isStatic;
      for (const m of d.methods) {
        const list = ci.methods.get(m.name) ?? [];
        list.push(m);
        ci.methods.set(m.name, list);
      }
      ci.ctors = d.ctors;
      ci.instFields = d.fields.filter((f) => !f.isStatic);
      ci.statFields = d.fields.filter((f) => f.isStatic);
      this.classes.set(d.name, ci);
    }
    for (const d of decls) {
      const ci = this.classes.get(d.name)!;
      if (d.parent && d.parent !== 'Object') {
        const p = this.classNamed(d.parent);
        if (!p) {
          throw new CompileError(
            LIB_TYPES.has(d.parent) || UNSUPPORTED_TYPES[d.parent]
              ? `Extending the library class \`${d.parent}\` is not supported yet.`
              : `cannot find symbol: class ${d.parent}`,
            d.line,
          );
        }
        if (p.isInterface) throw new CompileError(`\`${d.name}\` must use \`implements\` for the interface \`${p.name}\`.`, d.line);
        ci.parent = p;
      }
      for (const n of d.interfaces) {
        const p = this.classes.get(n);
        if (p) ci.interfaces.push(p);
        else if (LIB_TYPES.has(n) || FUNCTIONAL_TYPES.has(n)) ci.libInterfaces.push(n);
        else throw new CompileError(`cannot find symbol: class ${n}`, d.line);
      }
      if (d.outer) ci.outer = this.classes.get(d.outer) ?? null;
    }
    // cycles in the inheritance chain
    for (const ci of this.classes.values()) {
      let k = ci.parent;
      for (let n = 0; k && n < 100; n++) k = k.parent;
      if (k) throw new CompileError(`The class \`${ci.name}\` inherits from itself.`, ci.decl?.line ?? 0);
    }
    for (const ci of this.classes.values()) {
      for (const f of ci.decl!.fields) {
        const p = this.typeProblem(f.type);
        if (p) throw new CompileError(p, f.line);
      }
      for (const m of ci.decl!.methods) {
        const p = this.typeProblem(m.ret) ?? m.params.map((x) => this.typeProblem(x.type)).find((x) => x);
        if (p) throw new CompileError(p, m.line);
      }
    }
    setNodeClassHints([...this.classes.values()].filter((c) => this.hasSelfField(c)));
  }

  private hasSelfField(ci: ClassInfo): boolean {
    const names = new Set<string>();
    for (let k: ClassInfo | null = ci; k; k = k.parent) names.add(k.name);
    for (let k: ClassInfo | null = ci; k; k = k.parent) if (k.instFields.some((f) => names.has(f.type))) return true;
    return false;
  }

  /** Returns a message when the type is not one BrainCode knows, otherwise null. */
  private typeProblem(t: string): string | null {
    let base = t;
    while (base.endsWith('[]')) base = base.slice(0, -2);
    if (base === 'var' || base === 'void' || PRIMITIVES.has(base) || base === 'String' || base in BOXED) return null;
    if (this.classes.has(base) || LIB_TYPES.has(base) || this.prog.typeParams.has(base) || EXCEPTIONS[base]) return null;
    return UNSUPPORTED_TYPES[base] ?? `cannot find symbol: class ${base}`;
  }

  isSubtype(from: string, to: string): boolean {
    if (from === to || to === 'Object') return true;
    const ci = this.classNamed(from);
    if (ci) return isSubclassOf(ci, to);
    if (from === 'lambda') return FUNCTIONAL_TYPES.has(to) || (this.classes.get(to)?.isInterface ?? false);
    if (from === 'String') return to === 'CharSequence' || to === 'Comparable';
    if (from in { int: 1, long: 1, double: 1, char: 1, boolean: 1 }) return to === 'Comparable' || (to === 'Number' && from !== 'char' && from !== 'boolean');
    return (LIB_SUPERTYPES[from] ?? []).includes(to);
  }

  /** Static field lookup through a class, its parents, its interfaces. */
  private findStatic(ci: ClassInfo | null, name: string): Var | undefined {
    for (let k = ci; k; k = k.parent) {
      const v = this.statics.get(`${k.name}.${name}`);
      if (v) return v;
      for (const i of k.interfaces) {
        const w = this.findStatic(i, name);
        if (w) return w;
      }
    }
    return undefined;
  }

  lookupVar(name: string): Var | undefined {
    const fr = this.frame;
    for (let i = fr.scopes.length - 1; i >= 0; i--) {
      const v = fr.scopes[i].get(name);
      if (v) return v;
    }
    for (let o: JObj | null = fr.thisObj; o; o = o.outer) {
      const v = o.fields.get(name);
      if (v) return v;
    }
    for (let c = fr.cls; c; c = c.outer) {
      const v = this.findStatic(c, name);
      if (v) return v;
    }
    for (const [key, v] of this.statics) if (key.endsWith('.' + name)) return v;
    return undefined;
  }

  // ---------- step recording ----------
  private rec(line: number, note: string, error = false, force = false): void {
    if (this.quiet > 0 && !force) return;
    if (!force && this.steps.length >= MAX_STEPS) throw new Stop('steps');
    const state = this.snapshot();
    this.steps.push({
      line,
      note,
      vars: state.vars,
      state,
      stack: this.frames.slice(1).map((f) => f.label),
      out: this.curOut ? [...this.outLines, this.curOut] : [...this.outLines],
      error,
    });
    this.arrAccess = [];
    this.collAccess = [];
    this.keyAccess = [];
    this.hint = null;
    this.lastWrite = null;
    this.lastCall = null;
  }

  private varsNow(): [string, string][] {
    const out: [string, string][] = [];
    const fr = this.frame;
    if (fr.thisObj) out.push(['this', show({ t: fr.thisObj.cls.name, v: fr.thisObj }, 4)]);
    fr.scopes.forEach((sc, idx) => {
      for (const [n, v] of sc) {
        if (n === 'args' && idx === 0 && fr.name === 'main') continue;
        out.push([n, v.val === undefined ? '(not set yet)' : show(v.val)]);
      }
    });
    for (const [n, v] of this.statics) out.push([`${n.replace(/^.*\./, '')} (static)`, v.val === undefined ? '(not set yet)' : show(v.val)]);
    return out;
  }

  private snapshot(): LiveState {
    const vars = this.varsNow();
    const { visuals, message } = buildScene(this, this.mem);
    return { kind: 'live', visuals, message, vars };
  }

  equalsKey(a: Val, b: Val): boolean {
    return this.equals(a, b);
  }

  // ---------- running ----------
  run(): BuildResult {
    try {
      this.setup();
      let mainM: MethodDecl | undefined;
      for (const d of this.prog.classes) {
        mainM = d.methods.find((m) => m.name === 'main' && m.isStatic && m.params.length === 1 && m.params[0].type === 'String[]');
        if (mainM) break;
      }
      if (!mainM || !mainM.body) {
        throw new CompileError('There is no `public static void main(String[] args)` method. Java starts running your program from main.', 0);
      }
      this.runMain(mainM);
    } finally {
      hooks.str = null;
      typeHooks.isSubtype = (a, b) => a === b;
      typeHooks.isAny = (t) => t === 'Object';
      setNodeClassHints([]);
    }
    return { code: this.code, steps: this.steps };
  }

  private runMain(mainM: MethodDecl): void {
    const mainCls = this.classes.get(mainM.className)!;
    this.frames = [{ label: 'main', name: 'main', cls: mainCls, thisObj: null, ret: 'void', scopes: [new Map()] }];
    try {
      for (const ci of this.classes.values()) {
        for (const f of ci.statFields) this.statics.set(`${ci.name}.${f.name}`, { t: f.type, val: this.defaultVal(f.type) });
      }
      this.quiet++;
      for (const ci of this.classes.values()) {
        this.frame.cls = ci;
        for (const f of ci.statFields) {
          if (!f.init) continue;
          const v = f.init.k === 'arrlit' ? this.buildLit(f.init, f.type) : assignConv(this.eval(f.init), f.type);
          this.statics.get(`${ci.name}.${f.name}`)!.val = v;
        }
      }
      this.quiet--;
      this.frame.cls = mainCls;
      this.frame.scopes[0].set('args', { t: 'String[]', val: { t: 'String[]', v: this.newArr('String', 0) } });
      this.rec(mainM.line, 'The program starts here. Java always begins with the `main` method.');
      this.exec(mainM.body!);
      this.rec(mainM.body!.endLine, 'The end of `main` is reached, so the program is finished.');
    } catch (e) {
      this.quiet = 0;
      this.finishWithError(e);
    }
  }

  private defaultVal(t: string): Val {
    if (PRIMITIVES.has(t)) return { t, v: defaultFor(t) };
    if (t === 'String' || isArrT(t)) return { t, v: null };
    return NULL;
  }

  private finishWithError(e: unknown): void {
    if (e instanceof RangeError) e = new JavaThrow('StackOverflowError', '');
    if (e instanceof Stop) {
      if (e.reason === 'exit') this.rec(this.curLine, '`System.exit` was called, so the program ends here.', false, true);
      else if (e.reason === 'steps') {
        this.rec(this.curLine, `BrainCode stopped here after ${MAX_STEPS} steps to keep your computer fast. The program may have an endless loop, or it is just long. Try a smaller input to see all of it.`, true, true);
      } else this.rec(this.curLine, 'BrainCode stopped here because the program ran for too long or printed too much. It may have an endless loop.', true, true);
      return;
    }
    if (e instanceof JavaThrow) {
      if (e.compile) {
        this.outLines.push(`error: ${e.msg}`);
        this.curOut = '';
        this.rec(this.curLine, `Java would not even compile this: ${e.msg}`, true, true);
        return;
      }
      const ci = e.obj ? (e.obj.cls as ClassInfo) : this.classNamed(e.type);
      const msg = e.obj ? this.excMessage(e.obj) : e.msg;
      const qn = ci ? qualifiedName(ci) : e.type;
      if (this.curOut) {
        this.outLines.push(this.curOut);
        this.curOut = '';
      }
      this.outLines.push(`Exception in thread "main" ${qn}${msg ? ': ' + msg : ''}`);
      const builtinName = ci ? this.builtinAncestor(ci) : e.type;
      const help = EXCEPTION_HELP[ci?.name ?? e.type] ?? EXCEPTION_HELP[builtinName] ?? '';
      this.rec(this.curLine, `${ci?.name ?? e.type}${msg ? ': ' + msg : ''}. The program crashes here because nothing catches it. ${help}`.trim(), true, true);
      return;
    }
    throw e;
  }

  private builtinAncestor(ci: ClassInfo): string {
    let k: ClassInfo | null = ci;
    while (k && !k.builtin) k = k.parent;
    return k?.name ?? ci.name;
  }

  private excMessage(o: JObj): string | null {
    const m = o.fields.get('message')?.val;
    return m && m.v !== null ? String(m.v) : null;
  }

  // ---------- statements ----------
  private exec(s: Stmt): number {
    this.curLine = s.line;
    switch (s.k) {
      case 'block': {
        const fr = this.frame;
        fr.scopes.push(new Map());
        for (const st of s.body) {
          const r = this.exec(st);
          if (r !== NORMAL) {
            fr.scopes.pop();
            return r;
          }
        }
        fr.scopes.pop();
        return NORMAL;
      }
      case 'local':
        this.execLocal(s, true);
        return NORMAL;
      case 'expr': {
        const v = this.eval(s.e);
        this.rec(s.line, this.exprNote(s.e, v));
        return NORMAL;
      }
      case 'if': {
        const d = this.describe(s.c);
        this.rec(
          s.line,
          `Is \`${this.src(s.c)}\`? ${d.text}. ${d.val ? 'Yes, so the if-part runs.' : s.else ? 'No, so the else-part runs.' : 'No, so the if-part is skipped.'}`,
        );
        if (d.val) return this.exec(s.then);
        return s.else ? this.exec(s.else) : NORMAL;
      }
      case 'while': {
        let first = true;
        for (;;) {
          this.curLine = s.line;
          const d = this.describe(s.c);
          this.rec(
            s.line,
            `${first ? 'Check the loop condition' : 'Back at the top of the loop. Check again'}: is \`${this.src(s.c)}\`? ${d.text}. ${d.val ? 'Yes, so the loop body runs.' : 'No, so the loop ends.'}`,
          );
          first = false;
          if (!d.val) return NORMAL;
          const r = this.exec(s.body);
          if (r === BREAK) return NORMAL;
          if (r === RETURN) return RETURN;
        }
      }
      case 'dowhile': {
        for (;;) {
          const r = this.exec(s.body);
          if (r === BREAK) return NORMAL;
          if (r === RETURN) return RETURN;
          this.curLine = s.c.line;
          const d = this.describe(s.c);
          this.rec(s.c.line, `The body has run, now check: is \`${this.src(s.c)}\`? ${d.text}. ${d.val ? 'Yes, so run the body again.' : 'No, so the loop ends.'}`);
          if (!d.val) return NORMAL;
        }
      }
      case 'for': return this.execFor(s);
      case 'foreach': return this.execForEach(s);
      case 'return': {
        const fr = this.frame;
        let v: Val = VOID;
        if (s.e) {
          if (fr.ret === 'void') compileFail('incompatible types: unexpected return value');
          v = this.eval(s.e);
          if (fr.ret !== '?') v = assignConv(v, fr.ret);
        } else if (fr.ret !== 'void' && fr.ret !== '?') compileFail('missing return value');
        this.retVal = v;
        this.rec(
          s.line,
          v === VOID
            ? '`return;` leaves the method and goes back to the caller.'
            : `Return ${show(v)} to the caller${s.e && s.e.k !== 'lit' ? ` (the value of \`${this.src(s.e)}\`)` : ''}.`,
        );
        return RETURN;
      }
      case 'break':
        this.rec(s.line, '`break` leaves the loop (or switch) right away.');
        return BREAK;
      case 'continue':
        this.rec(s.line, '`continue` skips the rest of this round and goes on to the next one.');
        return CONTINUE;
      case 'switch': return this.execSwitch(s);
      case 'throw': {
        const v = this.eval(s.e);
        if (v.v === null) throwJava('NullPointerException', 'Cannot throw an exception because the value is null');
        if (!(v.v && v.v.kind === 'obj' && isSubclassOf(v.v.cls as ClassInfo, 'Throwable'))) {
          compileFail(`incompatible types: ${v.t} cannot be converted to Throwable`);
        }
        const o = v.v as JObj;
        throw new JavaThrow(o.cls.name, this.excMessage(o) ?? '', false, o);
      }
      case 'try': return this.execTry(s);
      case 'empty':
        return NORMAL;
    }
  }

  private execLocal(s: Extract<Stmt, { k: 'local' }>, record: boolean): void {
    const notes: string[] = [];
    for (const d of s.decls) {
      let t = s.type + '[]'.repeat(d.extra);
      this.checkTypeAt(t, d.line);
      let val: Val | undefined;
      if (d.init) {
        if (d.init.k === 'arrlit') {
          if (!isArrT(t)) compileFail(`illegal initializer for ${t}`);
          val = this.buildLit(d.init, t);
        } else {
          val = this.eval(d.init);
          if (t === 'var') {
            if (val.t === 'null') compileFail(`cannot infer type for local variable ${d.name}`);
            t = val.t;
          }
          val = assignConv(val, t);
        }
      } else if (t === 'var') compileFail(`cannot infer type for local variable ${d.name}`);
      const fr = this.frame;
      if (fr.scopes.some((sc) => sc.has(d.name))) compileFail(`variable ${d.name} is already defined in method ${fr.name}`);
      fr.scopes[fr.scopes.length - 1].set(d.name, { t, val });
      notes.push(this.declNote(d.name, t, d.init, val));
    }
    if (record) this.rec(s.line, notes.join(' '));
  }

  private checkTypeAt(t: string, _line: number): void {
    const p = this.typeProblem(t);
    if (p) compileFail(p);
  }

  private declNote(name: string, t: string, init: Expr | null, val: Val | undefined): string {
    if (!init || !val) return `Create the variable \`${t} ${name}\`. It has no value yet.`;
    if (isArrT(t)) {
      if (init.k === 'name') return `\`${name}\` now points to the same array as \`${init.name}\`. No copy is made, so changing one changes the other.`;
      if (init.k === 'newarr' || init.k === 'arrlit') {
        const a = val.v as JArr;
        return `Create ${t} \`${name}\` with ${a.data.length} item${a.data.length === 1 ? '' : 's'}: ${show(val, 10)}.`;
      }
      return `Store the array from \`${this.src(init)}\` in \`${name}\`: ${show(val, 10)}.`;
    }
    if (init.k === 'new' && val.v !== null) return `Create a new \`${init.cls}\` object with \`new\` and store a reference to it in \`${name}\`: ${show(val, 4)}.`;
    if (val.v !== null && typeof val.v === 'object' && (val.v.kind === 'obj' || val.v.kind === 'coll') && init.k === 'name') {
      return `\`${name}\` now refers to the same object as \`${init.name}\`. No copy is made.`;
    }
    if (init.k === 'lit') return `Create \`${t} ${name}\` and store ${show(val)} in it.`;
    return `Create \`${t} ${name}\` and store the value of \`${this.src(init)}\`, which is ${show(val, 6)}.`;
  }

  private exprNote(e: Expr, v: Val): string {
    if (this.hint) return this.hint;
    const w = this.lastWrite;
    if (w) {
      const was = w.old !== undefined ? ` (it was ${show(w.old)})` : '';
      if (e.k === 'incdec') return `\`${this.src(e)}\` changes \`${w.label}\` from ${w.old ? show(w.old) : '?'} to ${show(w.nw)}.`;
      if (w.op !== '=') return `\`${this.src(e)}\`: \`${w.label}\` was ${w.old ? show(w.old) : '?'}, now it is ${show(w.nw)}.`;
      if (w.label.includes('[')) {
        return w.value.k === 'lit'
          ? `Write ${show(w.nw)} into \`${w.label}\`${was}.`
          : `\`${this.src(e)}\` stores ${show(w.nw)} in \`${w.label}\`${was}.`;
      }
      if (w.label.includes('.')) return `Set the field \`${w.label}\` to ${show(w.nw, 4)}${was}.`;
      return w.value.k === 'lit' ? `Set \`${w.label}\` to ${show(w.nw)}${was}.` : `Work out \`${this.src(w.value)}\`, which is ${show(w.nw, 4)}, and store it in \`${w.label}\`${was}.`;
    }
    if (e.k === 'new') return `Create a new \`${e.cls}\` object. Nothing keeps a reference to it, so it is thrown away.`;
    if (e.k === 'call') {
      const c = this.lastCall;
      if (c) return v === VOID ? `The call \`${c.text}\` is finished.` : `The call \`${c.text}\` is finished. It returned ${show(c.val)}, but nothing uses that value.`;
      return `Run \`${this.src(e)}\`.`;
    }
    return `Run \`${this.src(e)}\`.`;
  }

  private execFor(s: Extract<Stmt, { k: 'for' }>): number {
    const fr = this.frame;
    fr.scopes.push(new Map());
    for (const i of s.init) {
      if (i.k === 'local') this.execLocal(i, false);
      else if (i.k === 'expr') this.eval(i.e);
    }
    const initText = s.init.length ? this.src({ start: s.init[0].start, end: s.init[s.init.length - 1].end }) : '';
    let first = true;
    for (;;) {
      let lead: string;
      if (first) lead = initText ? `The loop starts with \`${initText}\`. ` : 'The loop starts. ';
      else {
        for (const u of s.update) this.eval(u);
        lead = s.update.map((u) => this.updateText(u)).join(' ') + ' ';
      }
      this.curLine = s.line;
      const d = s.c ? this.describe(s.c) : { val: true, text: 'there is no condition, so it is always true' };
      this.rec(
        s.line,
        `${lead}Is \`${s.c ? this.src(s.c) : 'true'}\`? ${d.text}. ${d.val ? 'Yes, so the loop body runs.' : 'No, so the loop ends.'}`,
      );
      first = false;
      if (!d.val) break;
      const r = this.exec(s.body);
      if (r === BREAK) break;
      if (r === RETURN) {
        fr.scopes.pop();
        return RETURN;
      }
    }
    fr.scopes.pop();
    return NORMAL;
  }

  private updateText(u: Expr): string {
    const target = u.k === 'incdec' || u.k === 'assign' ? u.target : null;
    if (target && target.k === 'name') {
      const v = this.lookupVar(target.name);
      if (v && v.val !== undefined) return `\`${this.src(u)}\` makes \`${target.name}\` ${show(v.val)}.`;
    }
    return `\`${this.src(u)}\` runs.`;
  }

  private execForEach(s: Extract<Stmt, { k: 'foreach' }>): number {
    const it = this.eval(s.iter);
    if (it.v === null) throwJava('NullPointerException', `Cannot iterate because "${this.src(s.iter)}" is null`);
    const fr = this.frame;
    const run = (item: Val, note: string): number | null => {
      fr.scopes.push(new Map());
      const t = s.type === 'var' ? item.t : s.type;
      this.checkTypeAt(t, s.line);
      fr.scopes[fr.scopes.length - 1].set(s.name, { t, val: assignConv(item, t) });
      this.rec(s.line, note);
      const r = this.exec(s.body);
      fr.scopes.pop();
      if (r === BREAK) return NORMAL;
      if (r === RETURN) return RETURN;
      return null;
    };
    if (isArrT(it.t)) {
      const arr = it.v as JArr;
      for (let i = 0; i < arr.data.length; i++) {
        this.touch(arr, i, false);
        const item = refVal(arr.elem, arr.data[i]);
        const r = run(item, `Take the next item of the array: \`${s.name}\` = ${show(item, 4)} (index ${i}).`);
        if (r !== null) return r;
      }
      return NORMAL;
    }
    if (typeof it.v === 'object' && it.v.kind === 'coll') {
      const c = it.v as JBuiltin;
      if (isListC(c)) {
        const l = c as JList;
        const expected = l.mod;
        let cursor = 0;
        while (cursor !== l.items.length) {
          if (l.mod !== expected) throwJava('ConcurrentModificationException', '');
          this.touchSeq(l, cursor, false);
          const item = l.items[cursor++];
          const r = run(item, `Take the next item of the ${c.cls}: \`${s.name}\` = ${show(item, 4)} (item ${cursor - 1}).`);
          if (r !== null) return r;
        }
        return NORMAL;
      }
      const items = elementsOf(c);
      const expected = (c as JMapC | JPQ).mod;
      for (let i = 0; i < items.length; i++) {
        if ((c as JMapC | JPQ).mod !== expected) throwJava('ConcurrentModificationException', '');
        const item = items[i];
        const r = run(item, `Take the next item of the ${c.cls}: \`${s.name}\` = ${show(item, 4)}.`);
        if (r !== null) return r;
      }
      return NORMAL;
    }
    return compileFail('for-each is only supported on arrays and collections');
  }

  private execSwitch(s: Extract<Stmt, { k: 'switch' }>): number {
    const v = this.eval(s.e);
    let matched = -1;
    for (let i = 0; i < s.cases.length && matched < 0; i++) {
      const c = s.cases[i];
      if (c.labels && c.labels.some((l) => this.equals(this.eval(l), v))) matched = i;
    }
    if (matched < 0) matched = s.cases.findIndex((c) => c.labels === null);
    this.rec(
      s.line,
      matched < 0
        ? `\`switch\` on \`${this.src(s.e)}\` = ${show(v)}: no case matches and there is no default, so nothing runs.`
        : `\`switch\` on \`${this.src(s.e)}\` = ${show(v)}: jump to ${s.cases[matched].labels ? `\`case ${this.src(s.cases[matched].labels![0])}\`` : '`default`'}.${s.cases[matched].arrow ? '' : ' Without a `break`, Java keeps running the cases below it.'}`,
    );
    if (matched < 0) return NORMAL;
    const fr = this.frame;
    fr.scopes.push(new Map());
    for (let i = matched; i < s.cases.length; i++) {
      for (const st of s.cases[i].body) {
        const r = this.exec(st);
        if (r === BREAK) {
          fr.scopes.pop();
          return NORMAL;
        }
        if (r !== NORMAL) {
          fr.scopes.pop();
          return r;
        }
      }
      if (s.cases[i].arrow) break;
    }
    fr.scopes.pop();
    return NORMAL;
  }

  private excObject(e: JavaThrow): JObj {
    if (e.obj) return e.obj;
    const ci = this.excClass(e.type) ?? this.excClass('RuntimeException')!;
    const o: JObj = { kind: 'obj', id: this.newId(), cls: ci, fields: new Map(), outer: null };
    o.fields.set('message', { t: 'String', val: { t: 'String', v: e.msg === '' ? null : e.msg } });
    e.obj = o;
    return o;
  }

  private execTry(s: Extract<Stmt, { k: 'try' }>): number {
    const fr = this.frame;
    const depth = this.frames.length;
    const scopeDepth = fr.scopes.length;
    this.rec(s.line, s.catches.length ? 'Enter the `try` block. If an exception is thrown inside it, Java jumps to the matching `catch`.' : 'Enter the `try` block. Its `finally` part runs no matter what.');
    let r = NORMAL;
    let pending: unknown = null;
    try {
      r = this.exec(s.block);
    } catch (e0) {
      let e: unknown = e0;
      if (e instanceof RangeError) e = new JavaThrow('StackOverflowError', '');
      if (e instanceof JavaThrow && !e.compile) {
        this.frames.length = depth;
        fr.scopes.length = scopeDepth;
        const obj = this.excObject(e);
        const clause = s.catches.find((c) => c.types.some((t) => isSubclassOf(obj.cls as ClassInfo, t)));
        if (clause) {
          try {
            r = this.runCatch(clause, obj);
          } catch (e2) {
            pending = e2;
          }
        } else pending = e;
      } else pending = e;
    }
    if (pending instanceof Stop) throw pending;
    if (s.fin) {
      this.rec(s.fin.line, 'The `finally` block always runs, whether or not an exception happened.');
      const saved = this.retVal;
      const fr2 = this.exec(s.fin);
      if (fr2 !== NORMAL) return fr2;
      this.retVal = saved;
    }
    if (pending) throw pending;
    return r;
  }

  private runCatch(c: CatchClause, obj: JObj): number {
    const fr = this.frame;
    fr.scopes.push(new Map());
    const type = c.types.length === 1 ? c.types[0] : obj.cls.name;
    fr.scopes[fr.scopes.length - 1].set(c.name, { t: type, val: { t: obj.cls.name, v: obj } });
    const msg = this.excMessage(obj);
    this.rec(c.line, `\`${obj.cls.name}${msg ? ': ' + msg : ''}\` was thrown. This \`catch (${c.types.join(' | ')} ${c.name})\` handles it, so the program does not crash.`);
    const r = this.exec(c.body);
    fr.scopes.pop();
    return r;
  }

  /** Evaluates a condition and explains it with the real values. */
  private describe(e: Expr): { val: boolean; text: string } {
    if (e.k === 'binary') {
      if (e.op === '&&' || e.op === '||') {
        const l = this.describe(e.l);
        if (e.op === '&&' && !l.val) return { val: false, text: `${l.text}, so the rest is not even checked` };
        if (e.op === '||' && l.val) return { val: true, text: `${l.text}, so the rest is not even checked` };
        const r = this.describe(e.r);
        return { val: r.val, text: `${l.text} and ${r.text}` };
      }
      if (CMP.has(e.op)) {
        const l = this.eval(e.l);
        const r = this.eval(e.r);
        const val = compare(e.op, l, r);
        return { val, text: `${show(l, 4)} ${e.op} ${show(r, 4)} is ${val}` };
      }
    }
    if (e.k === 'unary' && e.op === '!') {
      const d = this.describe(e.e);
      return { val: !d.val, text: `${d.text}, and \`!\` flips it` };
    }
    const v = this.eval(e);
    if (v.t !== 'boolean') compileFail(`incompatible types: ${v.t} cannot be converted to boolean`);
    return { val: v.v, text: `it is ${v.v}` };
  }

  // ---------- expressions ----------
  private eval(e: Expr): Val {
    if (++this.ops > MAX_OPS) throw new Stop('ops');
    switch (e.k) {
      case 'lit':
        return { t: e.t, v: e.v };
      case 'name': {
        const v = this.lookupVar(e.name);
        if (!v) return compileFail(`cannot find symbol: variable ${e.name}`);
        if (v.val === undefined) return compileFail(`variable ${e.name} might not have been initialized`);
        return v.val;
      }
      case 'this': {
        const o = this.frame.thisObj;
        if (!o) return compileFail('non-static variable this cannot be referenced from a static context');
        return { t: o.cls.name, v: o };
      }
      case 'super':
        return compileFail('`super` can only be used like super.method() or super(...)');
      case 'member': return this.evalMember(e);
      case 'index': {
        const arr = this.arrOf(this.eval(e.arr), e.arr);
        const i = this.idxOf(this.eval(e.idx), arr);
        this.touch(arr, i, false);
        return refVal(arr.elem, arr.data[i]);
      }
      case 'call': return this.evalCall(e);
      case 'new': return this.evalNew(e);
      case 'unary': {
        if (e.op === '!') {
          const v = this.eval(e.e);
          if (v.t !== 'boolean') compileFail(`bad operand type ${v.t} for unary operator '!'`);
          return B(!v.v);
        }
        const v = this.eval(e.e);
        if (v.t === 'null') throwJava('NullPointerException', 'Cannot unbox a null value');
        if (!isNum(v.t)) compileFail(`bad operand type ${v.t} for unary operator '${e.op}'`);
        if (e.op === '-') return v.t === 'double' ? D(-v.v) : v.t === 'long' ? LNG(-v.v) : I(-v.v);
        if (e.op === '+') return v.t === 'char' ? I(v.v) : v;
        if (v.t === 'double') return compileFail("bad operand type double for unary operator '~'");
        return v.t === 'long' ? LNG(-v.v - 1) : I(~v.v);
      }
      case 'binary': {
        if (e.op === '&&' || e.op === '||') {
          const l = this.eval(e.l);
          if (l.t !== 'boolean') compileFail(`bad operand types for binary operator '${e.op}'`);
          if (e.op === '&&' ? !l.v : l.v) return l;
          const r = this.eval(e.r);
          if (r.t !== 'boolean') compileFail(`bad operand types for binary operator '${e.op}'`);
          return r;
        }
        const l = this.eval(e.l);
        const r = this.eval(e.r);
        if (CMP.has(e.op)) return B(compare(e.op, l, r));
        return arith(e.op, l, r);
      }
      case 'assign': return this.evalAssign(e);
      case 'incdec': {
        const lv = this.lvalue(e.target);
        const cur = lv.get();
        if (cur.t === 'null') throwJava('NullPointerException', 'Cannot unbox a null value');
        if (!isNum(cur.t)) compileFail(`bad operand type ${cur.t} for unary operator '${e.op}'`);
        const nv = castTo(arith(e.op === '++' ? '+' : '-', cur, I(1)), BOXED[lv.type] ?? lv.type);
        lv.set(nv);
        this.lastWrite = { label: lv.label, old: cur, nw: nv, op: e.op, value: e };
        return e.prefix ? nv : cur;
      }
      case 'cond': {
        const c = this.eval(e.c);
        if (c.t !== 'boolean') compileFail(`incompatible types: ${c.t} cannot be converted to boolean`);
        return c.v ? this.eval(e.a) : this.eval(e.b);
      }
      case 'cast': return castTo(this.eval(e.e), e.t);
      case 'switchx': {
        const v = this.eval(e.e);
        let matched = -1;
        for (let i = 0; i < e.cases.length && matched < 0; i++) {
          const c = e.cases[i];
          if (c.labels && c.labels.some((l) => this.equals(this.eval(l), v))) matched = i;
        }
        if (matched < 0) matched = e.cases.findIndex((c) => c.labels === null);
        if (matched < 0) return throwJava('MatchException', '');
        const c = e.cases[matched];
        this.rec(e.line, `\`switch\` on \`${this.src(e.e)}\` = ${show(v)}: the matching case gives the value.`);
        const b = c.body[0];
        if (c.arrow && c.body.length === 1 && b.k === 'expr') return this.eval(b.e);
        if (c.arrow && b && b.k === 'throw') {
          this.exec(b);
        }
        return compileFail('A switch expression whose cases use blocks or `yield` is not supported yet. Use `case X -> value;`.');
      }
      case 'instanceof': {
        const v = this.eval(e.e);
        const ok = v.v !== null && this.instanceOf(v, e.type);
        if (ok && e.bind) {
          const fr = this.frame;
          fr.scopes[fr.scopes.length - 1].set(e.bind, { t: e.type, val: v });
        }
        return B(ok);
      }
      case 'newarr': {
        const type = e.base + '[]'.repeat(e.dims.length + e.extra);
        this.checkTypeAt(e.base, e.line);
        if (e.init) return this.buildLit(e.init, type);
        const sizes = e.dims.map((d) => {
          const v = this.eval(d);
          if (v.t !== 'int' && v.t !== 'char') compileFail(`incompatible types: possible lossy conversion from ${v.t} to int`);
          if (v.v < 0) throwJava('NegativeArraySizeException', String(v.v));
          if (v.v > 1_000_000) throwJava('OutOfMemoryError', 'Java heap space');
          return v.v as number;
        });
        return { t: type, v: this.makeMulti(e.base, sizes, e.extra) };
      }
      case 'arrlit':
        return compileFail('An array initializer like {1, 2, 3} can only be used when declaring an array. Use `new int[] {1, 2, 3}` here.');
      case 'lambda': {
        const fr = this.frame;
        const l: JLambda = {
          kind: 'lam', id: this.newId(), params: e.params, body: e.body, scopes: [...fr.scopes], thisObj: fr.thisObj, cls: fr.cls, native: null,
        };
        return { t: 'lambda', v: l };
      }
      case 'mref': return this.evalMref(e);
    }
  }

  private instanceOf(v: Val, type: string): boolean {
    const t = BOXED[type] ?? type;
    if (t === 'Object') return true;
    if (v.t === t) return true;
    if (v.v !== null && typeof v.v === 'object' && v.v.kind === 'obj') return isSubclassOf(v.v.cls as ClassInfo, t);
    return this.isSubtype(v.t, t);
  }

  private makeMulti(base: string, sizes: number[], extra: number): JArr {
    const elem = base + '[]'.repeat(sizes.length - 1 + extra);
    const arr = this.newArr(elem, sizes[0]);
    if (sizes.length > 1) for (let i = 0; i < sizes[0]; i++) arr.data[i] = this.makeMulti(base, sizes.slice(1), extra);
    return arr;
  }

  private buildLit(lit: Expr, type: string): Val {
    if (lit.k !== 'arrlit') return assignConv(this.eval(lit), type);
    if (!isArrT(type)) return compileFail(`illegal initializer for ${type}`);
    const elem = elemOf(type);
    const items = lit.elems.map((el) => (el.k === 'arrlit' ? this.buildLit(el, elem) : assignConv(this.eval(el), elem)));
    return { t: type, v: this.wrapArr(elem, items.map((x) => x.v)) };
  }

  private arrOf(v: Val, node: Expr): JArr {
    if (!isArrT(v.t)) return compileFail(`array required, but ${v.t} found`);
    if (v.v === null) return throwJava('NullPointerException', `Cannot access an element because "${this.src(node)}" is null`);
    return v.v as JArr;
  }

  private idxOf(v: Val, arr: JArr): number {
    if (v.t !== 'int' && v.t !== 'char') return compileFail(`incompatible types: possible lossy conversion from ${v.t} to int`);
    const i: number = v.v;
    if (i < 0 || i >= arr.data.length) return throwJava('ArrayIndexOutOfBoundsException', `Index ${i} out of bounds for length ${arr.data.length}`);
    return i;
  }

  private fieldVar(o: JObj, name: string): Var | undefined {
    const own = o.fields.get(name);
    if (own) return own;
    return this.findStatic(o.cls as ClassInfo, name);
  }

  private evalMember(e: Extract<Expr, { k: 'member' }>): Val {
    if (e.obj.k === 'name' && !this.lookupVar(e.obj.name)) {
      const cls = e.obj.name;
      const ci = this.classes.get(cls);
      if (ci) {
        const v = this.findStatic(ci, e.name);
        if (!v) return compileFail(`cannot find symbol: variable ${e.name} in class ${cls}`);
        return v.val ?? compileFail(`variable ${e.name} might not have been initialized`);
      }
      const f = staticField(cls, e.name);
      if (f) return f;
      return compileFail(BUILTIN_CLASSES.has(cls) ? `cannot find symbol: ${cls}.${e.name}` : `cannot find symbol: variable ${cls}`);
    }
    const o = this.eval(e.obj);
    if (e.name === 'length' && isArrT(o.t)) {
      if (o.v === null) return throwJava('NullPointerException', `Cannot read the array length because "${this.src(e.obj)}" is null`);
      return I((o.v as JArr).data.length);
    }
    if (o.v === null) return throwJava('NullPointerException', `Cannot read field "${e.name}" because "${this.src(e.obj)}" is null`);
    if (typeof o.v === 'object' && o.v.kind === 'obj') {
      const v = this.fieldVar(o.v as JObj, e.name);
      if (!v) return compileFail(`cannot find symbol: variable ${e.name} in ${o.t}`);
      return v.val ?? compileFail(`variable ${e.name} might not have been initialized`);
    }
    return compileFail(`cannot find symbol: ${e.name} in ${o.t}`);
  }

  private lvalue(t: Expr): LValue {
    const varLv = (v: Var, label: string): LValue => ({
      type: v.t,
      label,
      get: () => {
        if (v.val === undefined) compileFail(`variable ${label} might not have been initialized`);
        return v.val;
      },
      peek: () => v.val,
      set: (x) => {
        v.val = x;
      },
    });
    switch (t.k) {
      case 'name': {
        const v = this.lookupVar(t.name);
        if (!v) return compileFail(`cannot find symbol: variable ${t.name}`);
        return varLv(v, t.name);
      }
      case 'index': {
        const arr = this.arrOf(this.eval(t.arr), t.arr);
        const i = this.idxOf(this.eval(t.idx), arr);
        return {
          type: arr.elem,
          label: `${this.src(t.arr)}[${i}]`,
          get: () => {
            this.touch(arr, i, false);
            return refVal(arr.elem, arr.data[i]);
          },
          peek: () => refVal(arr.elem, arr.data[i]),
          set: (x) => {
            arr.data[i] = x.v;
            this.touch(arr, i, true);
          },
        };
      }
      case 'member': {
        if (t.obj.k === 'name' && !this.lookupVar(t.obj.name) && this.classes.has(t.obj.name)) {
          const v = this.findStatic(this.classes.get(t.obj.name)!, t.name);
          if (v) return varLv(v, `${t.obj.name}.${t.name}`);
          return compileFail(`cannot find symbol: variable ${t.name} in class ${t.obj.name}`);
        }
        const o = this.eval(t.obj);
        if (o.v === null) return throwJava('NullPointerException', `Cannot assign field "${t.name}" because "${this.src(t.obj)}" is null`);
        if (typeof o.v === 'object' && o.v.kind === 'obj') {
          const v = this.fieldVar(o.v as JObj, t.name);
          if (!v) return compileFail(`cannot find symbol: variable ${t.name} in ${o.t}`);
          return varLv(v, this.src(t));
        }
        if (isArrT(o.t) && t.name === 'length') return compileFail('cannot assign a value to final variable length');
        return compileFail(`cannot assign a value to ${this.src(t)}`);
      }
      default:
        return compileFail('The left side of an assignment must be a variable or an array element.');
    }
  }

  private evalAssign(e: Extract<Expr, { k: 'assign' }>): Val {
    const lv = this.lvalue(e.target);
    let result: Val;
    if (e.op === '=') {
      if (e.value.k === 'arrlit') return compileFail('An array initializer like {1, 2, 3} can only be used when declaring an array. Use `new int[] {1, 2, 3}` here.');
      result = assignConv(this.eval(e.value), lv.type);
    } else {
      const cur = lv.get();
      const rhs = this.eval(e.value);
      result = castTo(arith(e.op.slice(0, -1), cur, rhs), BOXED[lv.type] ?? lv.type);
    }
    const old = lv.peek();
    lv.set(result);
    this.lastWrite = { label: lv.label, old, nw: result, op: e.op, value: e.value };
    return result;
  }

  // ---------- objects, constructors, methods ----------
  private evalNew(e: NewExpr): Val {
    const ci = this.classNamed(e.cls);
    const args = e.args.map((a) => this.eval(a));
    if (ci) return this.instantiate(ci, args, e);
    if (e.cls === 'String') return S(args.length === 0 ? '' : args[0].t === 'char[]' && args[0].v ? (args[0].v as JArr).data.map((c) => String.fromCharCode(c)).join('') : str(args[0]));
    if (e.cls === 'Object') {
      const o: JObj = { kind: 'obj', id: this.newId(), cls: emptyClass('Object'), fields: new Map(), outer: null };
      return { t: 'Object', v: o };
    }
    if (e.cls === 'Scanner') {
      const a = args[0];
      const text = a && a.t === 'String' ? (a.v as string) : this.input;
      return val(createColl(this, 'Scanner', [S(text)])!);
    }
    const msg = UNSUPPORTED_TYPES[e.cls];
    if (msg) return compileFail(msg);
    const c = createColl(this, e.cls, args);
    if (c) return val(c);
    return compileFail(`cannot find symbol: class ${e.cls}`);
  }

  private instantiate(ci: ClassInfo, args: Val[], e: NewExpr): Val {
    if (ci.isAbstract || ci.isInterface) compileFail(`${ci.name} is abstract; cannot be instantiated`);
    if (this.frames.length >= MAX_DEPTH) throwJava('StackOverflowError', '');
    const obj: JObj = { kind: 'obj', id: this.newId(), cls: ci, fields: new Map(), outer: null };
    if (!ci.isStatic && ci.outer) {
      let o = this.frame.thisObj;
      while (o && !isSubclassOf(o.cls as ClassInfo, ci.outer.name)) o = o.outer;
      obj.outer = o;
    }
    const chain: ClassInfo[] = [];
    for (let k: ClassInfo | null = ci; k; k = k.parent) chain.unshift(k);
    for (const k of chain) {
      if (k.builtin) obj.fields.set('message', { t: 'String', val: { t: 'String', v: null } });
      for (const f of k.instFields) obj.fields.set(f.name, { t: f.type, val: this.defaultVal(f.type) });
    }
    this.runCtor(ci, obj, args, e);
    return { t: ci.name, v: obj };
  }

  private pickCtor(ci: ClassInfo, args: Val[]): CtorDecl | null {
    const ok = ci.ctors.filter((c) => c.params.length === args.length && c.params.every((p, i) => canAssign(args[i].t, p.type)));
    if (ok.length === 0) {
      if (ci.ctors.length === 0 && args.length === 0) return null;
      compileFail(`constructor ${ci.name} cannot be applied to the given arguments (${args.map((a) => a.t).join(', ') || 'no arguments'})`);
    }
    ok.sort((a, b) => b.params.filter((p, i) => p.type === args[i].t).length - a.params.filter((p, i) => p.type === args[i].t).length);
    return ok[0];
  }

  private initFields(ci: ClassInfo, obj: JObj): void {
    if (!ci.instFields.some((f) => f.init)) return;
    const fr: Frame = { label: '<init>', name: '<init>', cls: ci, thisObj: obj, ret: 'void', scopes: [new Map()] };
    this.frames.push(fr);
    this.quiet++;
    for (const f of ci.instFields) {
      if (!f.init) continue;
      const v = f.init.k === 'arrlit' ? this.buildLit(f.init, f.type) : assignConv(this.eval(f.init), f.type);
      obj.fields.get(f.name)!.val = v;
    }
    this.quiet--;
    this.frames.pop();
  }

  private runCtor(ci: ClassInfo, obj: JObj, args: Val[], e: NewExpr | null): void {
    if (ci.builtin) {
      const m = args.find((a) => a.t === 'String');
      obj.fields.get('message')!.val = m ?? { t: 'String', v: null };
      return;
    }
    const ctor = this.pickCtor(ci, args);
    if (!ctor) {
      if (ci.parent) this.runCtor(ci.parent, obj, [], e);
      this.initFields(ci, obj);
      return;
    }
    const conv = args.map((a, i) => assignConv(a, ctor.params[i].type));
    const label = `new ${ci.name}(${conv.map((a, i) => (isArrT(a.t) && e ? this.src(e.args[i]) : show(a, 4, 1))).join(', ')})`;
    const pText = ctor.params.length ? ` The parameters get these values: ${ctor.params.map((p, i) => `\`${p.name}\` = ${show(conv[i], 4, 1)}`).join(', ')}.` : '';
    this.rec(e ? e.line : ctor.line, `Create a new \`${ci.name}\` object. Java runs its constructor.${pText}`);
    if (this.frames.length >= MAX_DEPTH) throwJava('StackOverflowError', '');
    const scope = new Map<string, Var>();
    ctor.params.forEach((p, i) => scope.set(p.name, { t: p.type, val: conv[i] }));
    const fr: Frame = { label, name: ci.name, cls: ci, thisObj: obj, ret: 'void', scopes: [scope] };
    this.frames.push(fr);
    let stmts = ctor.body.body;
    const first = stmts[0];
    let explicit: 'this' | 'super' | null = null;
    let eargs: Val[] = [];
    if (first && first.k === 'expr' && first.e.k === 'call' && first.e.target === null && (first.e.name === 'this' || first.e.name === 'super')) {
      explicit = first.e.name;
      this.curLine = first.line;
      eargs = first.e.args.map((a) => this.eval(a));
      stmts = stmts.slice(1);
      this.rec(
        first.line,
        explicit === 'this'
          ? 'Another constructor of the same class is called first (`this(...)`).'
          : `The constructor of the parent class \`${ci.parent?.name ?? 'Object'}\` runs first (\`super(...)\`).`,
      );
    }
    if (explicit === 'this') this.runCtor(ci, obj, eargs, null);
    else {
      if (ci.parent) this.runCtor(ci.parent, obj, explicit === 'super' ? eargs : [], null);
      this.initFields(ci, obj);
    }
    for (const st of stmts) {
      const r = this.exec(st);
      if (r === RETURN) break;
    }
    this.frames.pop();
    this.retVal = VOID;
  }

  /** Finds a method by name in a class, then its parents, then default methods of its interfaces. */
  private findVirtual(ci: ClassInfo | null, name: string, args: Val[], wantBody = true): MethodDecl | null {
    const pick = (ms: MethodDecl[] | undefined): MethodDecl | null => {
      if (!ms) return null;
      const ok = ms.filter((m) => m.params.length === args.length && (!wantBody || m.body) && m.params.every((p, i) => canAssign(args[i].t, p.type)));
      if (ok.length === 0) return null;
      ok.sort((a, b) => b.params.filter((p, i) => p.type === args[i].t).length - a.params.filter((p, i) => p.type === args[i].t).length);
      return ok[0];
    };
    for (let k = ci; k; k = k.parent) {
      const m = pick(k.methods.get(name));
      if (m) return m;
    }
    for (let k = ci; k; k = k.parent) {
      for (const i of k.interfaces) {
        const m = this.findVirtual(i, name, args, wantBody);
        if (m) return m;
      }
    }
    return null;
  }

  private declared(name: string): boolean {
    for (const ci of this.classes.values()) if (ci.methods.has(name)) return true;
    return false;
  }

  /** Runs a user-written method. `e` is null for calls made by the library (toString, compareTo ...): those are not shown step by step. */
  private invoke(m: MethodDecl, recv: JObj | null, args: Val[], e: Expr | null, argExprs: Expr[] | null): Val {
    if (!m.body) return compileFail(`the method ${m.name} is abstract and has no body`);
    if (this.frames.length >= MAX_DEPTH) throwJava('StackOverflowError', '');
    const conv = args.map((a, i) => assignConv(a, m.params[i].type));
    const lab = `${m.name}(${conv.map((a, i) => (isArrT(a.t) && argExprs && argExprs[i] ? this.src(argExprs[i]) : show(a, 4, 1))).join(', ')})`;
    const label = m.isStatic ? lab : `${recv ? recv.cls.name : m.className}.${lab}`;
    const silent = e === null;
    if (silent) this.quiet++;
    try {
      const pText = m.params.length ? ` The parameters get these values: ${m.params.map((p, i) => `\`${p.name}\` = ${show(conv[i], 6, 1)}`).join(', ')}.` : '';
      this.rec(e ? e.line : m.line, `Call \`${label}\`. Java jumps into the method \`${m.name}\`.${pText}`);
      const scope = new Map<string, Var>();
      m.params.forEach((p, i) => scope.set(p.name, { t: p.type, val: conv[i] }));
      this.frames.push({ label, name: m.name, cls: this.classes.get(m.className) ?? null, thisObj: m.isStatic ? null : recv, ret: m.ret, scopes: [scope] });
      const r = this.exec(m.body);
      if (r !== RETURN) {
        if (m.ret === 'void') this.rec(m.body.endLine, `The end of \`${m.name}\` is reached. Java goes back to where it was called.`);
        else compileFail(`missing return statement in method ${m.name}`);
      }
      this.frames.pop();
      const v = this.retVal;
      this.retVal = VOID;
      this.lastCall = { text: label, val: v };
      return v;
    } finally {
      if (silent) this.quiet--;
    }
  }

  private quietInvoke(m: MethodDecl, recv: JObj | null, args: Val[]): Val {
    const depth = this.frames.length;
    try {
      return this.invoke(m, recv, args, null, null);
    } catch (e) {
      if (!(e instanceof Stop)) this.frames.length = depth;
      throw e;
    }
  }

  private resolveUnqualified(name: string, args: Val[]): { m: MethodDecl; recv: JObj | null } {
    const fr = this.frame;
    // 1. the object we are inside of (virtual dispatch), then enclosing objects
    for (let o: JObj | null = fr.thisObj; o; o = o.outer) {
      const m = this.findVirtual(o.cls as ClassInfo, name, args);
      if (m) return { m, recv: m.isStatic ? null : o };
    }
    // 2. static methods of this class and the classes around it
    for (let c = fr.cls; c; c = c.outer) {
      const m = this.findVirtual(c, name, args);
      if (m) {
        if (!m.isStatic) compileFail(`non-static method ${name}(${m.params.map((p) => p.type).join(', ')}) cannot be referenced from a static context`);
        return { m, recv: null };
      }
    }
    for (const ci of this.classes.values()) {
      const m = this.findVirtual(ci, name, args);
      if (m && m.isStatic) return { m, recv: null };
    }
    if (!this.declared(name)) return compileFail(`cannot find symbol: method ${name}(${args.map((a) => a.t).join(', ')})`);
    return compileFail(`method ${name} cannot be applied to the given arguments (${args.map((a) => a.t).join(', ') || 'no arguments'})`);
  }

  private evalCall(e: CallExpr): Val {
    const t = e.target;
    if (t === null) {
      if (e.name === 'this' || e.name === 'super') return compileFail(`call to ${e.name} must be the first statement in a constructor`);
      const args = e.args.map((a) => this.eval(a));
      if (this.frame.thisObj && !this.declared(e.name)) return this.objectMethod(this.frame.thisObj, e.name, args, e);
      const { m, recv } = this.resolveUnqualified(e.name, args);
      return this.invoke(m, recv, args, e, e.args);
    }
    if (t.k === 'super') {
      const args = e.args.map((a) => this.eval(a));
      const here = this.frame.cls;
      const m = this.findVirtual(here?.parent ?? null, e.name, args) ?? (here ? this.findInterfaceDefault(here, e.name, args) : null);
      if (m) return this.invoke(m, this.frame.thisObj, args, e, e.args);
      if (this.frame.thisObj && e.name in { toString: 1, equals: 1, hashCode: 1 }) return this.objectMethod(this.frame.thisObj, e.name, args);
      return compileFail(`cannot find symbol: method ${e.name} in the parent class`);
    }
    if (t.k === 'member' && t.obj.k === 'name' && t.obj.name === 'System' && (t.name === 'out' || t.name === 'err') && !this.lookupVar('System')) {
      return this.sysOut(e);
    }
    if (t.k === 'name' && !this.lookupVar(t.name)) {
      const args = e.args.map((a) => this.eval(a));
      const ci = this.classes.get(t.name);
      if (ci) {
        const m = this.findVirtual(ci, e.name, args);
        if (!m) return compileFail(`cannot find symbol: method ${e.name}(${args.map((a) => a.t).join(', ')}) in class ${t.name}`);
        if (!m.isStatic) compileFail(`non-static method ${e.name}() cannot be referenced from a static context`);
        return this.invoke(m, null, args, e, e.args);
      }
      const r = callStatic2(this, t.name, e.name, args) ?? callStatic(this, t.name, e.name, args);
      if (r) {
        if (t.name === 'Arrays' && (e.name === 'sort' || e.name === 'fill')) this.hint = `\`${this.src(e)}\` changes the array in place. Now: ${show(args[0], 10)}.`;
        if (t.name === 'System' && e.name === 'arraycopy') this.hint = `\`System.arraycopy\` copied ${args[4].v} item(s) from one array to the other.`;
        if (t.name === 'Collections' && ['sort', 'reverse', 'swap', 'shuffle'].includes(e.name)) this.hint = `\`${this.src(e)}\` changes the list in place. Now: ${show(args[0], 8)}.`;
        return r;
      }
      return compileFail(BUILTIN_CLASSES.has(t.name) ? `cannot find symbol: method ${e.name} in ${t.name}` : `cannot find symbol: variable ${t.name}`);
    }
    const o = this.eval(t);
    const args = e.args.map((a) => this.eval(a));
    if (o.v === null) {
      const dt = t.k === 'name' ? this.lookupVar(t.name)?.t : null;
      return throwJava('NullPointerException', `Cannot invoke "${dt ?? 'Object'}.${e.name}()" because "${this.src(t)}" is null`);
    }
    const objRemove = e.name === 'remove' && e.args.length === 1 && this.isBoxedExpr(e.args[0]);
    return this.callOnValue(o, e.name, args, e, objRemove, t, e.args);
  }

  /** `list.remove(x)`: Java removes by position for an int and by value for an Integer. We guess from how the argument is written. */
  private isBoxedExpr(a: Expr): boolean {
    switch (a.k) {
      case 'cast': return !PRIMITIVES.has(a.t);
      case 'name': {
        const v = this.lookupVar(a.name);
        return !!v && !PRIMITIVES.has(v.t);
      }
      case 'call': {
        if (a.name === 'valueOf') return true;
        if (a.target === null) {
          for (const ci of this.classes.values()) for (const m of ci.methods.get(a.name) ?? []) if (!PRIMITIVES.has(m.ret)) return true;
          return false;
        }
        return !['size', 'indexOf', 'lastIndexOf', 'length', 'intValue', 'hashCode', 'ordinal', 'compareTo', 'compare', 'nextInt', 'parseInt', 'abs', 'max', 'min'].includes(a.name);
      }
      default: return false;
    }
  }

  private findInterfaceDefault(ci: ClassInfo, name: string, args: Val[]): MethodDecl | null {
    for (const i of ci.interfaces) {
      const m = this.findVirtual(i, name, args);
      if (m) return m;
    }
    return null;
  }

  private callOnValue(o: Val, name: string, args: Val[], e: CallExpr | null, objRemove = false, targetExpr: Expr | null = null, argExprs: Expr[] | null = null): Val {
    const v = o.v;
    // user objects and built-in exceptions
    if (v !== null && typeof v === 'object' && v.kind === 'obj') {
      const obj = v as JObj;
      const m = this.findVirtual(obj.cls as ClassInfo, name, args);
      if (m) return this.invoke(m, m.isStatic ? null : obj, args, e, argExprs);
      return this.objectMethod(obj, name, args, e);
    }
    if (v !== null && typeof v === 'object' && v.kind === 'coll') {
      const c = v as JBuiltin;
      const r = callColl(this, c, name, args, objRemove);
      if (r) {
        if (e && this.hint === null) this.hint = this.collHint(c, name, args, r, e);
        return r;
      }
      return compileFail(`cannot find symbol: method ${name}(${args.map((a) => a.t).join(', ')}) in ${c.cls}`);
    }
    if (o.t === 'lambda') {
      const extra = lambdaExtra(this, o, name, args);
      if (extra) return extra;
      return this.callLambda(v as JLambda, args);
    }
    if (o.t === 'String') {
      const r = callString(this, v as string, name, args);
      if (r) return r;
      return compileFail(`cannot find symbol: method ${name}(${args.map((a) => a.t).join(', ')}) in String`);
    }
    if (isArrT(o.t)) {
      if (name === 'clone') return { t: o.t, v: this.wrapArr((v as JArr).elem, [...(v as JArr).data]) };
      if (name === 'length') return compileFail('For an array, use `.length` without parentheses.');
      if (name === 'equals') return B(args[0].v === v);
      if (name === 'hashCode') return I(identityHash((v as JArr).id));
      if (name === 'getClass') return this.classVal(o.t);
    }
    if (o.t === 'Class') {
      if (name === 'getSimpleName' || name === 'getName') return S((v as { name: string }).name);
    }
    if (PRIMITIVES.has(o.t)) {
      const r = this.primitiveMethod(o, name, args);
      if (r) return r;
    }
    return compileFail(`cannot call method ${name}() on a value of type ${o.t}${targetExpr ? ` (\`${this.src(targetExpr)}\`)` : ''}`);
  }

  private classVal(name: string): Val {
    return { t: 'Class', v: { kind: 'cls', id: 0, name } };
  }

  private primitiveMethod(o: Val, name: string, args: Val[]): Val | undefined {
    switch (name) {
      case 'intValue': return I(o.t === 'double' ? castTo(o, 'int').v : o.v);
      case 'longValue': return castTo(o, 'long');
      case 'doubleValue': return D(o.v);
      case 'charValue':
      case 'booleanValue': return o;
      case 'toString': return S(str(o));
      case 'hashCode': return I(this.hash(o));
      case 'equals': return B(this.equals(o, args[0]));
      case 'compareTo':
      case 'compare': return I(naturalCompare(o, args[0]) ?? 0);
      case 'isNaN': return B(Number.isNaN(o.v));
      case 'getClass': return this.classVal(o.t === 'int' ? 'Integer' : o.t === 'char' ? 'Character' : o.t[0].toUpperCase() + o.t.slice(1));
      default: return undefined;
    }
  }

  /** Methods every object has, plus the Throwable methods of exceptions. */
  private objectMethod(obj: JObj, name: string, args: Val[], e: CallExpr | null = null): Val {
    const ci = obj.cls as ClassInfo;
    const isExc = isSubclassOf(ci, 'Throwable');
    switch (name) {
      case 'toString': return S(this.objToString({ t: ci.name, v: obj }, true));
      case 'equals': return B(args[0].v === obj);
      case 'hashCode': return I(identityHash(obj.id));
      case 'getClass': return this.classVal(ci.name);
      default: break;
    }
    if (isExc) {
      switch (name) {
        case 'getMessage':
        case 'getLocalizedMessage': {
          const m = this.excMessage(obj);
          return m === null ? { t: 'String', v: null } : S(m);
        }
        case 'getCause': return NULL;
        case 'printStackTrace': {
          this.print(this.objToString({ t: ci.name, v: obj }, true), true);
          this.print('\tat Main.main(Main.java)', true);
          return VOID;
        }
        case 'getStackTrace': return { t: 'String[]', v: this.wrapArr('String', []) };
        default: break;
      }
    }
    return compileFail(`cannot find symbol: method ${name}(${args.map((a) => a.t).join(', ')}) in ${ci.name}${e ? '' : ''}`);
  }

  private collHint(c: JBuiltin, name: string, args: Val[], result: Val, e: CallExpr): string | null {
    const verbs: Record<string, string> = {
      add: 'adds', push: 'pushes', offer: 'adds', addFirst: 'adds at the front', addLast: 'adds at the end', put: 'stores',
      pop: 'pops', poll: 'removes the front item', remove: 'removes', clear: 'empties', set: 'replaces', sort: 'sorts',
      putIfAbsent: 'stores if missing', merge: 'merges', computeIfAbsent: 'creates if missing', pollFirst: 'removes the first', pollLast: 'removes the last',
    };
    const verb = verbs[name];
    if (!verb) return null;
    const now = c.cls === 'StringBuilder' ? '' : ` Now: ${show(val(c), 8, 1).replace(/^[A-Za-z]+#\d+ /, '')}`;
    const ret = result === VOID || result.t === 'boolean' && name === 'add' ? '' : ` It returns ${show(result, 4)}.`;
    return `\`${this.src(e)}\` ${verb}${args.length === 1 ? ' ' + show(args[0], 4) : ''}.${ret}${now}`;
  }

  private evalMref(e: Extract<Expr, { k: 'mref' }>): Val {
    const t = e.target;
    const clsName = t.k === 'name' && !this.lookupVar(t.name) ? t.name : null;
    const recv = clsName ? null : this.eval(t);
    const fn = (args: Val[]): Val => {
      if (clsName) {
        if (e.name === 'new') return this.instantiateWith(clsName, args);
        const ci = this.classes.get(clsName);
        if (ci) {
          const m = this.findVirtual(ci, e.name, args);
          if (m && m.isStatic) return this.quietInvoke(m, null, args);
          const m2 = this.findVirtual(ci, e.name, args.slice(1));
          if (m2 && args[0].v) return this.quietInvoke(m2, args[0].v as JObj, args.slice(1));
          return compileFail(`cannot find symbol: method ${e.name} in ${clsName}`);
        }
        const r = callStatic2(this, clsName, e.name, args) ?? callStatic(this, clsName, e.name, args);
        if (r) return r;
        if (args.length > 0) return this.callOnValue(args[0], e.name, args.slice(1), null);
        return compileFail(`cannot find symbol: method ${e.name} in ${clsName}`);
      }
      return this.callOnValue(recv!, e.name, args, null);
    };
    return this.makeNative(fn);
  }

  private instantiateWith(cls: string, args: Val[]): Val {
    const ci = this.classNamed(cls);
    if (ci) return this.instantiate(ci, args, { k: 'new', cls, args: [], line: this.curLine, start: 0, end: 0 } as NewExpr);
    const c = createColl(this, cls, args);
    if (c) return val(c);
    return compileFail(`cannot find symbol: class ${cls}`);
  }

  // ---------- lambdas ----------
  private callLambda(l: JLambda, args: Val[]): Val {
    if (l.native) return l.native(args);
    if (args.length !== l.params.length) compileFail(`a lambda with ${l.params.length} parameter(s) was called with ${args.length} argument(s)`);
    if (this.frames.length >= MAX_DEPTH) throwJava('StackOverflowError', '');
    const scope = new Map<string, Var>();
    l.params.forEach((p, i) => scope.set(p, { t: 'var', val: args[i] }));
    this.frames.push({ label: 'λ', name: 'lambda', cls: l.cls, thisObj: l.thisObj, ret: '?', scopes: [...l.scopes, scope] });
    let result: Val = VOID;
    const body = l.body!;
    if (body.k === 'block') {
      const r = this.exec(body as Stmt);
      result = r === RETURN ? this.retVal : VOID;
      this.retVal = VOID;
    } else result = this.eval(body as Expr);
    this.frames.pop();
    return result;
  }

  /** Calls a lambda, comparator or functional object on behalf of the library (not shown step by step). */
  callFn(f: Val, args: Val[]): Val {
    if (f.v === null) throwJava('NullPointerException', 'Cannot call a null function');
    const depth = this.frames.length;
    this.quiet++;
    try {
      if (f.t === 'lambda') return this.callLambda(f.v as JLambda, args);
      if (typeof f.v === 'object' && f.v.kind === 'obj') {
        const o = f.v as JObj;
        for (const nm of ['compare', 'apply', 'test', 'accept', 'get', 'run', 'applyAsInt', 'compareTo']) {
          const m = this.findVirtual(o.cls as ClassInfo, nm, args);
          if (m) return this.invoke(m, m.isStatic ? null : o, args, null, null);
        }
      }
      return compileFail(`${f.t} is not a function (a lambda or an object with a compare/apply/test method is expected)`);
    } catch (e) {
      if (!(e instanceof Stop)) this.frames.length = depth;
      throw e;
    } finally {
      this.quiet--;
    }
  }

  // ---------- equality, hashing, ordering, text (used by collections and printing) ----------
  objToString(v: Val, direct = false): string {
    if (v.v === null) return 'null';
    if (v.t === 'lambda') return `Main$$Lambda@${identityHash((v.v as JLambda).id).toString(16)}`;
    if (v.t === 'Class') return `class ${(v.v as { name: string }).name}`;
    const o = v.v;
    if (typeof o === 'object' && o.kind === 'obj') {
      const obj = o as JObj;
      const ci = obj.cls as ClassInfo;
      if (!direct) {
        const m = this.findVirtual(ci, 'toString', []);
        if (m) {
          const r = this.quietInvoke(m, obj, []);
          return r.v === null ? 'null' : str(r);
        }
      }
      if (isSubclassOf(ci, 'Throwable')) {
        const msg = this.excMessage(obj);
        return `${qualifiedName(ci)}${msg !== null ? ': ' + msg : ''}`;
      }
      return `${ci.name}@${identityHash(obj.id).toString(16)}`;
    }
    if (typeof o === 'object' && o.kind === 'coll') return collToString(this, o as JBuiltin);
    return String(o);
  }

  str(v: Val): string {
    return str(v);
  }

  equals(a: Val, b: Val): boolean {
    if (a.v === null || b.v === null) return a.v === b.v;
    if (isNum(a.t) && isNum(b.t)) return a.t === b.t && a.v === b.v;
    if (a.t === 'String' || b.t === 'String' || a.t === 'boolean') return a.t === b.t && a.v === b.v;
    if (typeof a.v === 'object' && a.v.kind === 'obj') {
      const m = this.findVirtual((a.v as JObj).cls as ClassInfo, 'equals', [b]);
      if (m) return this.quietInvoke(m, a.v as JObj, [b]).v === true;
      return a.v === b.v;
    }
    if (typeof a.v === 'object' && a.v.kind === 'coll' && typeof b.v === 'object' && b.v !== null && b.v.kind === 'coll') return collEquals(this, a.v, b.v);
    return a.v === b.v;
  }

  hash(v: Val): number {
    if (v.v === null) return 0;
    switch (v.t) {
      case 'int':
      case 'char':
        return v.v | 0;
      case 'boolean':
        return v.v ? 1231 : 1237;
      case 'long': {
        const hi = Math.floor(v.v / 4294967296);
        const lo = (v.v - hi * 4294967296) >>> 0;
        return (lo ^ hi) | 0;
      }
      case 'double': {
        const buf = new DataView(new ArrayBuffer(8));
        buf.setFloat64(0, v.v);
        return (buf.getInt32(0) ^ buf.getInt32(4)) | 0;
      }
      case 'String': {
        let h = 0;
        for (let i = 0; i < v.v.length; i++) h = (Math.imul(31, h) + v.v.charCodeAt(i)) | 0;
        return h;
      }
      default:
        break;
    }
    if (typeof v.v === 'object') {
      if (v.v.kind === 'obj') {
        const m = this.findVirtual((v.v as JObj).cls as ClassInfo, 'hashCode', []);
        if (m) return this.quietInvoke(m, v.v as JObj, []).v | 0;
        return identityHash((v.v as JObj).id);
      }
      if (v.v.kind === 'coll') return collHash(this, v.v);
      if (typeof v.v.id === 'number') return identityHash(v.v.id);
    }
    return 0;
  }

  cmp(a: Val, b: Val): number {
    const n = naturalCompare(a, b);
    if (n !== null) return n;
    if (a.v !== null && typeof a.v === 'object' && a.v.kind === 'obj') {
      const m = this.findVirtual((a.v as JObj).cls as ClassInfo, 'compareTo', [b]);
      if (m) return this.quietInvoke(m, a.v as JObj, [b]).v as number;
    }
    return throwJava('ClassCastException', `class ${a.t} cannot be cast to class java.lang.Comparable`);
  }

  private sysOut(e: CallExpr): Val {
    const args = e.args.map((a) => this.eval(a));
    const name = e.name;
    if (name === 'println' || name === 'print') {
      if (args.length > 1) compileFail(`no suitable method found for ${name}(${args.map((a) => a.t).join(',')})`);
      let text = '';
      if (args.length === 1) {
        const a = args[0];
        text = a.t === 'char[]' && a.v ? (a.v as JArr).data.map((c) => String.fromCharCode(c)).join('') : str(a);
      }
      this.print(text, name === 'println');
      this.hint = args.length === 0 ? 'Print an empty line.' : `Print ${text.length > 40 ? 'the text' : `\`${text.replace(/\n/g, '\\n')}\``} on the screen${name === 'println' ? ' and move to a new line' : ''}.`;
      return VOID;
    }
    if (name === 'printf' || name === 'format') {
      if (args.length === 0 || args[0].t !== 'String') return compileFail(`${name} needs a text pattern first`);
      const text = javaFormat(args[0].v, args.slice(1));
      this.print(text, false);
      this.hint = `\`printf\` fills the pattern and prints \`${text.replace(/\n/g, '\\n')}\`.`;
      return VOID;
    }
    if (name === 'flush') return VOID;
    return compileFail(`cannot find symbol: method ${name} in PrintStream`);
  }
}

/** Runs a Java program and records every step. Throws CompileError for syntax errors and unsupported features. */
export function runJava(code: string, input = ''): BuildResult {
  const prog = parseProgram(code);
  return new Interp(code, prog, input).run();
}

export { CompileError };
export type { ClassDecl };
