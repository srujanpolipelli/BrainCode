import { CompileError, lex, type Tok } from './lexer';
import type {
  CatchClause, ClassDecl, CtorDecl, Declarator, Expr, FieldDecl, MethodDecl, Param, Program, Stmt, SwitchCase,
} from './ast';

const PRIMS = new Set(['int', 'long', 'double', 'boolean', 'char', 'byte', 'short', 'float']);
const NORM: Record<string, string> = { short: 'int', byte: 'int', float: 'double', Short: 'Integer', Byte: 'Integer', Float: 'Double' };
const MODIFIERS = new Set(['public', 'private', 'protected', 'static', 'final', 'abstract', 'synchronized', 'volatile', 'transient', 'native']);
const ASSIGN_OPS = new Set(['=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>=', '>>>=']);
const BIN_PREC: Record<string, number> = {
  '||': 1, '&&': 2, '|': 3, '^': 4, '&': 5, '==': 6, '!=': 6, '<': 7, '>': 7, '<=': 7, '>=': 7,
  '<<': 8, '>>': 8, '>>>': 8, '+': 9, '-': 9, '*': 10, '/': 10, '%': 10,
};

export function normType(name: string): string {
  return NORM[name] ?? name;
}

interface TypeScan {
  end: number;
  name: string;
  dims: number;
}

class Parser {
  toks: Tok[];
  p = 0;
  prevEnd = 0;
  indexNames = new Set<string>();
  typeParams = new Set<string>();
  classes: ClassDecl[] = [];

  constructor(code: string) {
    this.toks = lex(code);
  }

  // ---------- token helpers ----------
  get t(): Tok {
    return this.toks[this.p];
  }
  at(off = 0): Tok {
    return this.toks[Math.min(this.p + off, this.toks.length - 1)];
  }
  next(): Tok {
    const t = this.toks[this.p];
    if (t.k !== 'eof') {
      this.p++;
      this.prevEnd = t.end;
    }
    return t;
  }
  isOp(s: string, off = 0): boolean {
    const t = this.at(off);
    return t.k === 'op' && t.s === s;
  }
  isKw(s: string, off = 0): boolean {
    const t = this.at(off);
    return t.k === 'kw' && t.s === s;
  }
  eatOp(s: string): boolean {
    if (this.isOp(s)) {
      this.next();
      return true;
    }
    return false;
  }
  err(msg: string, line = this.t.line): never {
    throw new CompileError(msg, line);
  }
  expectOp(s: string): Tok {
    if (this.isOp(s)) return this.next();
    const prev = this.toks[this.p - 1];
    const line = (s === ';' || s === ')' || s === '}') && prev ? prev.line : this.t.line;
    return this.err(`Expected '${s}' but found '${this.t.s}'.`, line);
  }
  expectId(what = 'a name'): Tok {
    if (this.t.k === 'id') return this.next();
    return this.err(`Expected ${what} but found '${this.t.s}'.`);
  }
  skipTo(s: string): void {
    while (this.t.k !== 'eof' && !this.isOp(s)) this.next();
    this.expectOp(s);
  }

  /** Skips @Override and friends. */
  skipAnnotations(): void {
    while (this.isOp('@') && this.at(1).k === 'id') {
      this.next();
      this.next();
      while (this.isOp('.') && this.at(1).k === 'id') {
        this.next();
        this.next();
      }
      if (this.isOp('(')) {
        let depth = 0;
        do {
          if (this.isOp('(')) depth++;
          else if (this.isOp(')')) depth--;
          this.next();
        } while (depth > 0 && this.t.k !== 'eof');
      }
    }
  }

  /** Skips <T, U extends X> after a class or method name and remembers T and U. */
  skipTypeParams(): void {
    if (!this.isOp('<')) return;
    let depth = 0;
    let expectName = true;
    do {
      const t = this.t;
      if (t.k === 'eof') this.err("Generic type parameters are never closed (missing '>').");
      if (t.k === 'op' && t.s === '<') depth++;
      else if (t.k === 'op' && t.s === '>') depth--;
      else if (t.k === 'op' && t.s === '>>') depth -= 2;
      else if (t.k === 'id' && depth === 1 && expectName) {
        this.typeParams.add(t.s);
        expectName = false;
      } else if (t.k === 'op' && t.s === ',' && depth === 1) expectName = true;
      this.next();
    } while (depth > 0);
  }

  // ---------- types ----------
  scanType(p: number): TypeScan | null {
    const first = this.toks[p];
    if (!first || !(first.k === 'id' || (first.k === 'kw' && PRIMS.has(first.s)))) return null;
    let q = p + 1;
    let name = first.s;
    while (this.toks[q]?.k === 'op' && this.toks[q].s === '.' && this.toks[q + 1]?.k === 'id') {
      name = this.toks[q + 1].s;
      q += 2;
    }
    if (this.toks[q]?.k === 'op' && this.toks[q].s === '<') {
      let depth = 0;
      do {
        const t = this.toks[q];
        if (!t) return null;
        if (t.k === 'op' && t.s === '<') depth++;
        else if (t.k === 'op' && t.s === '>') depth--;
        else if (t.k === 'op' && t.s === '>>') depth -= 2;
        else if (t.k === 'op' && t.s === '>>>') depth -= 3;
        else if (
          !(
            t.k === 'id' ||
            (t.k === 'kw' && (PRIMS.has(t.s) || t.s === 'extends' || t.s === 'super')) ||
            (t.k === 'op' && [',', '?', '.', '[', ']'].includes(t.s))
          )
        ) {
          return null;
        }
        q++;
      } while (depth > 0);
    }
    let dims = 0;
    while (this.toks[q]?.s === '[' && this.toks[q + 1]?.s === ']') {
      dims++;
      q += 2;
    }
    return { end: q, name, dims };
  }

  isDeclStart(): boolean {
    const t = this.t;
    if (t.k === 'kw' && t.s === 'final') return true;
    if (t.k === 'kw' && PRIMS.has(t.s)) return !this.isOp('.', 1);
    if (t.k === 'id') {
      const ty = this.scanType(this.p);
      if (!ty) return false;
      const a = this.toks[ty.end];
      const b = this.toks[ty.end + 1];
      return a?.k === 'id' && b?.k === 'op' && ['=', ';', ',', ':', '['].includes(b.s);
    }
    return false;
  }

  parseType(allowVoid = false): string {
    const t = this.t;
    if (allowVoid && t.k === 'kw' && t.s === 'void') {
      this.next();
      return 'void';
    }
    const ty = this.scanType(this.p);
    if (!ty) return this.err(`Expected a type (like int or String) but found '${t.s}'.`);
    this.p = ty.end;
    this.prevEnd = this.toks[this.p - 1].end;
    return normType(ty.name) + '[]'.repeat(ty.dims);
  }

  // ---------- program and classes ----------
  parseProgram(): Program {
    while (this.t.k !== 'eof') {
      if (this.isKw('package') || this.isKw('import')) {
        this.skipTo(';');
        continue;
      }
      if (this.eatOp(';')) continue;
      this.parseTopLevel();
    }
    if (this.classes.length === 0) this.err('There is no class yet. Start with: public class Main { public static void main(String[] args) { ... } }', 0);
    return { classes: this.classes, indexNames: this.indexNames, typeParams: this.typeParams };
  }

  private modifiers(): { isStatic: boolean; isAbstract: boolean; isDefault: boolean } {
    const m = { isStatic: false, isAbstract: false, isDefault: false };
    for (;;) {
      this.skipAnnotations();
      const t = this.t;
      if (t.k === 'kw' && MODIFIERS.has(t.s)) {
        if (t.s === 'static') m.isStatic = true;
        if (t.s === 'abstract') m.isAbstract = true;
        this.next();
      } else if (t.k === 'kw' && t.s === 'default' && !this.isOp(':', 1) && !this.isOp('->', 1)) {
        m.isDefault = true;
        this.next();
      } else break;
    }
    return m;
  }

  parseTopLevel(): void {
    const m = this.modifiers();
    this.parseClassDecl(null, true, m.isAbstract);
  }

  /** Parses `class X ...` or `interface X ...` (the modifiers are already read) and adds it to the class list. */
  parseClassDecl(outer: string | null, isStatic: boolean, isAbstract: boolean): void {
    const kw = this.t;
    if (this.isKw('enum') || (kw.k === 'id' && kw.s === 'record')) this.err(`\`${kw.s}\` declarations are not supported yet.`);
    if (!(this.isKw('class') || this.isKw('interface'))) {
      this.err(`Expected 'class' but found '${kw.s}'. Put your code inside a class.`);
    }
    this.next();
    const kind = kw.s as 'class' | 'interface';
    const name = this.expectId('the class name').s;
    this.skipTypeParams();
    let parent: string | null = null;
    const interfaces: string[] = [];
    if (this.isKw('extends')) {
      this.next();
      if (kind === 'class') parent = this.parseTypeName();
      else {
        do interfaces.push(this.parseTypeName());
        while (this.eatOp(','));
      }
    }
    if (this.isKw('implements')) {
      this.next();
      do interfaces.push(this.parseTypeName());
      while (this.eatOp(','));
    }
    this.expectOp('{');
    const cls: ClassDecl = {
      name, kind, parent, interfaces, isAbstract: isAbstract || kind === 'interface', isStatic: isStatic || kind === 'interface',
      outer, fields: [], methods: [], ctors: [], line: kw.line,
    };
    this.classes.push(cls);
    while (!this.isOp('}')) {
      if (this.t.k === 'eof') this.err("The class is never closed (missing '}').");
      if (this.eatOp(';')) continue;
      this.parseMember(cls);
    }
    this.next();
  }

  parseTypeName(): string {
    const ty = this.scanType(this.p);
    if (!ty) return this.err(`Expected a class name but found '${this.t.s}'.`);
    this.p = ty.end;
    this.prevEnd = this.toks[this.p - 1].end;
    return ty.name;
  }

  parseMember(cls: ClassDecl): void {
    const m = this.modifiers();
    if (this.isKw('class') || this.isKw('interface') || this.isKw('enum')) {
      this.parseClassDecl(cls.name, m.isStatic || cls.kind === 'interface', m.isAbstract);
      return;
    }
    if (this.isOp('{')) this.err('Initializer blocks are not supported yet. Set the values in the constructor or in the field declaration.');
    this.skipTypeParams();
    const line = this.t.line;
    // constructor
    if (this.t.k === 'id' && this.t.s === cls.name && this.isOp('(', 1)) {
      this.next();
      const params = this.parseParams();
      this.skipThrows();
      if (!this.isOp('{')) this.err(`Expected '{' to start the constructor but found '${this.t.s}'.`);
      const body = this.parseBlock() as Extract<Stmt, { k: 'block' }>;
      const ctor: CtorDecl = { params, body, line, className: cls.name };
      cls.ctors.push(ctor);
      return;
    }
    const type = this.parseType(true);
    const nameTok = this.expectId('a name');
    if (this.isOp('(')) {
      const params = this.parseParams();
      while (this.isOp('[') && this.isOp(']', 1)) {
        this.next();
        this.next();
      }
      this.skipThrows();
      let body: MethodDecl['body'] = null;
      let isAbstract = m.isAbstract;
      if (this.isOp('{')) body = this.parseBlock() as Extract<Stmt, { k: 'block' }>;
      else {
        this.expectOp(';');
        if (cls.kind === 'class' && !m.isAbstract) this.err(`The method \`${nameTok.s}\` needs a body (or the word \`abstract\`).`, line);
        isAbstract = true;
      }
      cls.methods.push({
        name: nameTok.s, params, ret: type, body, line, isStatic: m.isStatic, isAbstract: isAbstract && body === null, className: cls.name,
      });
      return;
    }
    if (type === 'void') this.err("A variable can't have the type void.", line);
    let name = nameTok;
    for (;;) {
      let extra = 0;
      while (this.isOp('[') && this.isOp(']', 1)) {
        extra++;
        this.next();
        this.next();
      }
      let init: Expr | null = null;
      if (this.eatOp('=')) init = this.isOp('{') ? this.parseArrayLit() : this.parseExpr();
      const f: FieldDecl = {
        name: name.s, type: type + '[]'.repeat(extra), init, line: name.line, isStatic: m.isStatic || cls.kind === 'interface', className: cls.name,
      };
      cls.fields.push(f);
      if (!this.eatOp(',')) break;
      name = this.expectId('a name');
    }
    this.expectOp(';');
  }

  skipThrows(): void {
    if (this.isKw('throws')) {
      this.next();
      while (this.t.k === 'id' || this.isOp('.') || this.isOp(',')) this.next();
    }
  }

  parseParams(): Param[] {
    this.expectOp('(');
    const params: Param[] = [];
    if (!this.isOp(')')) {
      do {
        this.skipAnnotations();
        if (this.isKw('final')) this.next();
        const type = this.parseType();
        if (this.isOp('...')) this.err('Varargs (`...`) are not supported yet.');
        const n = this.expectId('a parameter name');
        let extra = 0;
        while (this.isOp('[') && this.isOp(']', 1)) {
          extra++;
          this.next();
          this.next();
        }
        params.push({ type: type + '[]'.repeat(extra), name: n.s });
      } while (this.eatOp(','));
    }
    this.expectOp(')');
    return params;
  }

  // ---------- statements ----------
  mk(st: Tok, node: object): Stmt {
    return { ...node, line: st.line, start: st.start, end: this.prevEnd } as Stmt;
  }

  parseBlock(): Stmt {
    const st = this.expectOp('{');
    const body: Stmt[] = [];
    while (!this.isOp('}')) {
      if (this.t.k === 'eof') this.err("A block is never closed (missing '}').", st.line);
      body.push(this.parseStatement());
    }
    const close = this.next();
    return this.mk(st, { k: 'block', body, endLine: close.line });
  }

  parseStatement(): Stmt {
    const t = this.t;
    if (t.k === 'op') {
      if (t.s === '{') return this.parseBlock();
      if (t.s === ';') {
        this.next();
        return this.mk(t, { k: 'empty' });
      }
      if (t.s === '@') this.skipAnnotations();
    }
    if (t.k === 'kw') {
      switch (t.s) {
        case 'if': return this.parseIf();
        case 'while': {
          this.next();
          this.expectOp('(');
          const c = this.parseExpr();
          this.expectOp(')');
          const body = this.parseStatement();
          return this.mk(t, { k: 'while', c, body });
        }
        case 'do': {
          this.next();
          const body = this.parseStatement();
          if (!this.isKw('while')) this.err("Expected 'while' after the body of do.");
          this.next();
          this.expectOp('(');
          const c = this.parseExpr();
          this.expectOp(')');
          this.expectOp(';');
          return this.mk(t, { k: 'dowhile', c, body });
        }
        case 'for': return this.parseFor();
        case 'return': {
          this.next();
          const e = this.isOp(';') ? null : this.parseExpr();
          this.expectOp(';');
          return this.mk(t, { k: 'return', e });
        }
        case 'break':
        case 'continue': {
          this.next();
          if (this.t.k === 'id') this.err('Labeled break and continue are not supported yet.');
          this.expectOp(';');
          return this.mk(t, { k: t.s });
        }
        case 'switch': return this.parseSwitch();
        case 'throw': {
          this.next();
          const e = this.parseExpr();
          this.expectOp(';');
          return this.mk(t, { k: 'throw', e });
        }
        case 'try': return this.parseTry();
        case 'synchronized': return this.err('`synchronized` and threads are not supported.');
        case 'class':
        case 'interface':
        case 'enum':
          return this.err('Classes inside methods are not supported yet. Move the class outside of the method.');
        default: break;
      }
    }
    if (t.k === 'id' && this.isOp(':', 1)) this.err('Labels are not supported yet.');
    if (this.isDeclStart()) return this.parseLocal(true);
    const e = this.parseExpr();
    if (!(e.k === 'assign' || e.k === 'incdec' || e.k === 'call' || e.k === 'new')) {
      this.err('This is not a statement. A statement must do something, like an assignment or a method call.', t.line);
    }
    this.expectOp(';');
    return this.mk(t, { k: 'expr', e });
  }

  parseLocal(semi: boolean): Stmt {
    const st = this.t;
    if (this.isKw('final')) this.next();
    const type = this.parseType();
    const decls: Declarator[] = [];
    do {
      const nt = this.expectId('a variable name');
      let extra = 0;
      while (this.isOp('[') && this.isOp(']', 1)) {
        extra++;
        this.next();
        this.next();
      }
      let init: Expr | null = null;
      if (this.eatOp('=')) init = this.isOp('{') ? this.parseArrayLit() : this.parseExpr();
      decls.push({ name: nt.s, extra, init, line: nt.line });
    } while (this.eatOp(','));
    if (semi) this.expectOp(';');
    return this.mk(st, { k: 'local', type, decls });
  }

  parseIf(): Stmt {
    const st = this.next();
    this.expectOp('(');
    const c = this.parseExpr();
    this.expectOp(')');
    const then = this.parseStatement();
    let els: Stmt | null = null;
    if (this.isKw('else')) {
      this.next();
      els = this.parseStatement();
    }
    return this.mk(st, { k: 'if', c, then, else: els });
  }

  parseFor(): Stmt {
    const st = this.next();
    this.expectOp('(');
    let q = this.p;
    if (this.isKw('final')) q++;
    const ty = this.scanType(q);
    if (ty && this.toks[ty.end]?.k === 'id' && this.toks[ty.end + 1]?.s === ':') {
      if (this.isKw('final')) this.next();
      const type = this.parseType();
      const name = this.expectId().s;
      this.expectOp(':');
      const iter = this.parseExpr();
      this.expectOp(')');
      const body = this.parseStatement();
      return this.mk(st, { k: 'foreach', type, name, iter, body });
    }
    const init: Stmt[] = [];
    if (!this.isOp(';')) {
      if (this.isDeclStart()) init.push(this.parseLocal(false));
      else {
        do {
          const s = this.t;
          const e = this.parseExpr();
          init.push(this.mk(s, { k: 'expr', e }));
        } while (this.eatOp(','));
      }
    }
    this.expectOp(';');
    const c = this.isOp(';') ? null : this.parseExpr();
    this.expectOp(';');
    const update: Expr[] = [];
    if (!this.isOp(')')) {
      do update.push(this.parseExpr());
      while (this.eatOp(','));
    }
    this.expectOp(')');
    const body = this.parseStatement();
    return this.mk(st, { k: 'for', init, c, update, body });
  }

  parseSwitch(): Stmt {
    const st = this.next();
    const { e, cases } = this.parseSwitchBody();
    return this.mk(st, { k: 'switch', e, cases });
  }

  /** Everything after the word `switch`: the value and the list of cases. Shared by the statement and the expression form. */
  parseSwitchBody(): { e: Expr; cases: SwitchCase[] } {
    this.expectOp('(');
    const e = this.parseExpr();
    this.expectOp(')');
    this.expectOp('{');
    const cases: SwitchCase[] = [];
    while (!this.isOp('}')) {
      const line = this.t.line;
      let labels: Expr[] | null;
      if (this.isKw('case')) {
        this.next();
        labels = [];
        do labels.push(this.parseTernary());
        while (this.eatOp(','));
      } else if (this.isKw('default')) {
        this.next();
        labels = null;
      } else return this.err(`Expected 'case' or 'default' but found '${this.t.s}'.`);
      const body: Stmt[] = [];
      if (this.isOp('->')) {
        this.next();
        const s0 = this.t;
        if (this.isOp('{')) body.push(this.parseBlock());
        else if (this.isKw('throw')) body.push(this.parseStatement());
        else {
          const ex = this.parseExpr();
          this.expectOp(';');
          body.push(this.mk(s0, { k: 'expr', e: ex }));
        }
        cases.push({ labels, body, line, arrow: true });
        continue;
      }
      this.expectOp(':');
      while (!(this.isKw('case') || this.isKw('default') || this.isOp('}'))) {
        if (this.t.k === 'eof') this.err("The switch is never closed (missing '}').");
        body.push(this.parseStatement());
      }
      cases.push({ labels, body, line, arrow: false });
    }
    this.next();
    return { e, cases };
  }

  parseTry(): Stmt {
    const st = this.next();
    if (this.isOp('(')) this.err('`try` with resources is not supported yet.');
    const block = this.parseBlock();
    const catches: CatchClause[] = [];
    while (this.isKw('catch')) {
      const line = this.next().line;
      this.expectOp('(');
      if (this.isKw('final')) this.next();
      const types = [this.parseTypeName()];
      while (this.eatOp('|')) types.push(this.parseTypeName());
      const name = this.expectId('a variable name').s;
      this.expectOp(')');
      catches.push({ types, name, body: this.parseBlock(), line });
    }
    let fin: Stmt | null = null;
    if (this.isKw('finally')) {
      this.next();
      fin = this.parseBlock();
    }
    if (catches.length === 0 && !fin) this.err("`try` needs a `catch` or a `finally` block.", st.line);
    return this.mk(st, { k: 'try', block, catches, fin });
  }

  // ---------- expressions ----------
  mkE(st: Tok, node: object): Expr {
    return { ...node, line: st.line, start: st.start, end: this.prevEnd } as Expr;
  }

  parseExpr(): Expr {
    return this.parseAssign();
  }

  parseAssign(): Expr {
    const st = this.t;
    const lhs = this.parseTernary();
    if (this.t.k === 'op' && ASSIGN_OPS.has(this.t.s)) {
      const op = this.next().s;
      if (!(lhs.k === 'name' || lhs.k === 'index' || lhs.k === 'member')) {
        this.err('The left side of an assignment must be a variable or an array element.', st.line);
      }
      const value = this.parseAssign();
      return this.mkE(st, { k: 'assign', op, target: lhs, value });
    }
    return lhs;
  }

  parseTernary(): Expr {
    const st = this.t;
    const c = this.parseBinary(1);
    if (this.isOp('?')) {
      this.next();
      const a = this.parseAssign();
      this.expectOp(':');
      const b = this.parseTernary();
      return this.mkE(st, { k: 'cond', c, a, b });
    }
    return c;
  }

  parseBinary(min: number): Expr {
    const st = this.t;
    let left = this.parseUnary();
    for (;;) {
      const t = this.t;
      if (t.k === 'kw' && t.s === 'instanceof') {
        if (7 < min) break;
        this.next();
        const type = this.parseType();
        let bind: string | null = null;
        if (this.t.k === 'id') bind = this.next().s;
        left = this.mkE(st, { k: 'instanceof', e: left, type, bind });
        continue;
      }
      if (t.k !== 'op') break;
      const prec = BIN_PREC[t.s];
      if (prec === undefined || prec < min) break;
      this.next();
      const right = this.parseBinary(prec + 1);
      left = this.mkE(st, { k: 'binary', op: t.s, l: left, r: right });
    }
    return left;
  }

  /** `(Name) value` is a cast when what follows can only start a value. */
  private looksLikeClassCast(): boolean {
    const a = this.at(1);
    if (!(a.k === 'id' && /^[A-Z]/.test(a.s) && this.isOp(')', 2))) return false;
    const n = this.at(3);
    if (n.k === 'id' || n.k === 'int' || n.k === 'long' || n.k === 'double' || n.k === 'char' || n.k === 'string') return true;
    if (n.k === 'kw') return ['new', 'this', 'true', 'false', 'null', 'super'].includes(n.s);
    return n.k === 'op' && ['(', '!', '~'].includes(n.s);
  }

  parseUnary(): Expr {
    const st = this.t;
    if (st.k === 'op') {
      if (st.s === '-' || st.s === '+' || st.s === '!' || st.s === '~') {
        this.next();
        const e = this.parseUnary();
        if (st.s === '-' && e.k === 'lit' && (e.t === 'int' || e.t === 'long' || e.t === 'double') && typeof e.v === 'number') {
          return this.mkE(st, { k: 'lit', t: e.t, v: -e.v });
        }
        return this.mkE(st, { k: 'unary', op: st.s, e });
      }
      if (st.s === '++' || st.s === '--') {
        this.next();
        const target = this.parseUnary();
        return this.mkE(st, { k: 'incdec', op: st.s, prefix: true, target });
      }
      if (st.s === '(' && this.at(1).k === 'kw' && PRIMS.has(this.at(1).s)) {
        let q = this.p + 2;
        while (this.toks[q]?.s === '[' && this.toks[q + 1]?.s === ']') q += 2;
        if (this.toks[q]?.s === ')') {
          this.next();
          const t = normType(this.next().s);
          let dims = 0;
          while (this.isOp('[')) {
            this.next();
            this.next();
            dims++;
          }
          this.expectOp(')');
          const e = this.parseUnary();
          return this.mkE(st, { k: 'cast', t: t + '[]'.repeat(dims), e });
        }
      }
      if (st.s === '(' && this.looksLikeClassCast()) {
        this.next();
        const t = normType(this.next().s);
        this.expectOp(')');
        const e = this.parseUnary();
        return this.mkE(st, { k: 'cast', t, e });
      }
    }
    return this.parsePostfix(this.parsePrimary(), st);
  }

  parsePostfix(base: Expr, st: Tok): Expr {
    let e = base;
    for (;;) {
      if (this.isOp('.')) {
        this.next();
        if (this.isOp('<')) this.skipTypeParams();
        const nameTok = this.expectId('a member name');
        if (this.isOp('(')) {
          const args = this.parseArgs();
          e = this.mkE(st, { k: 'call', target: e, name: nameTok.s, args });
        } else e = this.mkE(st, { k: 'member', obj: e, name: nameTok.s });
      } else if (this.isOp('[')) {
        this.next();
        const idx = this.parseExpr();
        this.expectOp(']');
        if (idx.k === 'name') this.indexNames.add(idx.name);
        e = this.mkE(st, { k: 'index', arr: e, idx });
      } else if (this.isOp('++') || this.isOp('--')) {
        const op = this.next().s as '++' | '--';
        e = this.mkE(st, { k: 'incdec', op, prefix: false, target: e });
      } else if (this.isOp('::')) {
        this.next();
        const nm = this.isKw('new') ? this.next() : this.expectId('a method name');
        e = this.mkE(st, { k: 'mref', target: e, name: nm.s });
      } else break;
    }
    return e;
  }

  parseArgs(): Expr[] {
    this.expectOp('(');
    const args: Expr[] = [];
    if (!this.isOp(')')) {
      do args.push(this.parseExpr());
      while (this.eatOp(','));
    }
    this.expectOp(')');
    return args;
  }

  /** At '(' : true when the matching ')' is followed by '->'. */
  private isLambdaParens(): boolean {
    let q = this.p;
    let depth = 0;
    do {
      const t = this.toks[q];
      if (!t || t.k === 'eof') return false;
      if (t.k === 'op' && t.s === '(') depth++;
      else if (t.k === 'op' && t.s === ')') depth--;
      q++;
    } while (depth > 0);
    return this.toks[q]?.k === 'op' && this.toks[q].s === '->';
  }

  private parseLambdaBody(st: Tok, params: string[]): Expr {
    this.expectOp('->');
    const body = this.isOp('{') ? this.parseBlock() : this.parseExpr();
    return this.mkE(st, { k: 'lambda', params, body });
  }

  parsePrimary(): Expr {
    const t = this.t;
    switch (t.k) {
      case 'int':
      case 'long':
      case 'double':
        this.next();
        return this.mkE(t, { k: 'lit', t: t.k, v: t.v as number });
      case 'char':
        this.next();
        return this.mkE(t, { k: 'lit', t: 'char', v: t.v as number });
      case 'string':
        this.next();
        return this.mkE(t, { k: 'lit', t: 'String', v: t.v as string });
      case 'kw':
        if (t.s === 'true' || t.s === 'false') {
          this.next();
          return this.mkE(t, { k: 'lit', t: 'boolean', v: t.s === 'true' });
        }
        if (t.s === 'null') {
          this.next();
          return this.mkE(t, { k: 'lit', t: 'null', v: null });
        }
        if (t.s === 'new') return this.parseNew();
        if (t.s === 'switch') {
          this.next();
          const { e, cases } = this.parseSwitchBody();
          return this.mkE(t, { k: 'switchx', e, cases });
        }
        if (t.s === 'this' || t.s === 'super') {
          this.next();
          if (this.isOp('(')) {
            const args = this.parseArgs();
            return this.mkE(t, { k: 'call', target: null, name: t.s, args });
          }
          if (t.s === 'super' && !this.isOp('.')) this.err("`super` must be followed by '.' or '('.");
          return this.mkE(t, { k: t.s });
        }
        if (PRIMS.has(t.s) && this.isOp('[', 1)) return this.err('Array class literals are not supported.');
        break;
      case 'id': {
        if (this.isOp('->', 1)) {
          this.next();
          return this.parseLambdaBody(t, [t.s]);
        }
        this.next();
        if (this.isOp('(')) {
          const args = this.parseArgs();
          return this.mkE(t, { k: 'call', target: null, name: t.s, args });
        }
        return this.mkE(t, { k: 'name', name: t.s });
      }
      case 'op':
        if (t.s === '(') {
          if (this.isLambdaParens()) {
            this.next();
            const params: string[] = [];
            let last: string | null = null;
            while (!this.isOp(')')) {
              if (this.t.k === 'id') last = this.t.s;
              if (this.isOp(',')) {
                if (last) params.push(last);
                last = null;
              }
              this.next();
            }
            if (last) params.push(last);
            this.next();
            return this.parseLambdaBody(t, params);
          }
          this.next();
          const e = this.parseExpr();
          this.expectOp(')');
          return e;
        }
        break;
      default:
        break;
    }
    return this.err(`Unexpected '${t.s}'. Expected a value or expression here.`);
  }

  parseNew(): Expr {
    const st = this.next();
    const t = this.t;
    if (!(t.k === 'id' || (t.k === 'kw' && PRIMS.has(t.s)))) this.err("Expected a type after 'new'.");
    this.next();
    let name = t.s;
    while (this.isOp('.') && this.at(1).k === 'id') {
      this.next();
      name = this.next().s;
    }
    if (this.isOp('<')) {
      // generic arguments, or the diamond <>
      let depth = 0;
      do {
        if (this.isOp('<')) depth++;
        else if (this.isOp('>')) depth--;
        else if (this.isOp('>>')) depth -= 2;
        else if (this.t.k === 'eof' || this.isOp(';')) this.err("Generic type arguments are never closed (missing '>').");
        this.next();
      } while (depth > 0);
    }
    if (this.isOp('[')) {
      const base = normType(name);
      const dims: Expr[] = [];
      let extra = 0;
      while (this.isOp('[')) {
        this.next();
        if (this.isOp(']')) {
          this.next();
          extra++;
        } else {
          if (extra > 0) this.err('The size of an array must come before any empty [ ].');
          dims.push(this.parseExpr());
          this.expectOp(']');
        }
      }
      let init: Expr | null = null;
      if (this.isOp('{')) {
        if (dims.length) this.err('You can give an array a size or a list of values, not both.');
        init = this.parseArrayLit();
      } else if (dims.length === 0) this.err('The array needs a size, for example `new int[5]`.');
      return this.mkE(st, { k: 'newarr', base, dims, extra, init });
    }
    if (!this.isOp('(')) return this.err(`Expected '(' or '[' after \`new ${name}\` but found '${this.t.s}'.`);
    const args = this.parseArgs();
    if (this.isOp('{')) this.err('Anonymous classes (`new Foo() { ... }`) are not supported yet. Write a named class instead.');
    return this.mkE(st, { k: 'new', cls: normType(name), args });
  }

  parseArrayLit(): Expr {
    const st = this.expectOp('{');
    const elems: Expr[] = [];
    while (!this.isOp('}')) {
      elems.push(this.isOp('{') ? this.parseArrayLit() : this.parseExpr());
      if (!this.eatOp(',')) break;
    }
    this.expectOp('}');
    return this.mkE(st, { k: 'arrlit', elems });
  }
}

export function parseProgram(code: string): Program {
  return new Parser(code).parseProgram();
}
