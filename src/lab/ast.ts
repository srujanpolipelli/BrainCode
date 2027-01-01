export interface Span {
  line: number;
  start: number;
  end: number;
}

export type Expr = Span &
  (
    | { k: 'lit'; t: string; v: number | string | boolean | null }
    | { k: 'name'; name: string }
    | { k: 'this' }
    | { k: 'super' }
    | { k: 'member'; obj: Expr; name: string }
    | { k: 'index'; arr: Expr; idx: Expr }
    | { k: 'call'; target: Expr | null; name: string; args: Expr[] }
    | { k: 'new'; cls: string; args: Expr[] }
    | { k: 'unary'; op: string; e: Expr }
    | { k: 'binary'; op: string; l: Expr; r: Expr }
    | { k: 'assign'; op: string; target: Expr; value: Expr }
    | { k: 'incdec'; op: '++' | '--'; prefix: boolean; target: Expr }
    | { k: 'cond'; c: Expr; a: Expr; b: Expr }
    | { k: 'cast'; t: string; e: Expr }
    | { k: 'instanceof'; e: Expr; type: string; bind: string | null }
    | { k: 'newarr'; base: string; dims: Expr[]; extra: number; init: Expr | null }
    | { k: 'arrlit'; elems: Expr[] }
    | { k: 'switchx'; e: Expr; cases: SwitchCase[] }
    | { k: 'lambda'; params: string[]; body: Expr | Stmt }
    | { k: 'mref'; target: Expr; name: string }
  );

export interface Declarator {
  name: string;
  extra: number;
  init: Expr | null;
  line: number;
}

export interface SwitchCase {
  /** null means `default`. */
  labels: Expr[] | null;
  body: Stmt[];
  line: number;
  /** `case x ->` form: no fall-through. */
  arrow: boolean;
}

export interface CatchClause {
  types: string[];
  name: string;
  body: Stmt;
  line: number;
}

export type Stmt = Span &
  (
    | { k: 'block'; body: Stmt[]; endLine: number }
    | { k: 'local'; type: string; decls: Declarator[] }
    | { k: 'expr'; e: Expr }
    | { k: 'if'; c: Expr; then: Stmt; else: Stmt | null }
    | { k: 'while'; c: Expr; body: Stmt }
    | { k: 'dowhile'; c: Expr; body: Stmt }
    | { k: 'for'; init: Stmt[]; c: Expr | null; update: Expr[]; body: Stmt }
    | { k: 'foreach'; type: string; name: string; iter: Expr; body: Stmt }
    | { k: 'return'; e: Expr | null }
    | { k: 'break' }
    | { k: 'continue' }
    | { k: 'switch'; e: Expr; cases: SwitchCase[] }
    | { k: 'throw'; e: Expr }
    | { k: 'try'; block: Stmt; catches: CatchClause[]; fin: Stmt | null }
    | { k: 'empty' }
  );

export interface Param {
  type: string;
  name: string;
}

export interface MethodDecl {
  name: string;
  params: Param[];
  ret: string;
  /** null for abstract and interface methods. */
  body: Extract<Stmt, { k: 'block' }> | null;
  line: number;
  isStatic: boolean;
  isAbstract: boolean;
  className: string;
}

export interface CtorDecl {
  params: Param[];
  body: Extract<Stmt, { k: 'block' }>;
  line: number;
  className: string;
}

export interface FieldDecl {
  name: string;
  type: string;
  init: Expr | null;
  line: number;
  isStatic: boolean;
  className: string;
}

export interface ClassDecl {
  name: string;
  kind: 'class' | 'interface';
  parent: string | null;
  interfaces: string[];
  isAbstract: boolean;
  /** Static nested classes and top-level classes have no outer instance. */
  isStatic: boolean;
  outer: string | null;
  fields: FieldDecl[];
  methods: MethodDecl[];
  ctors: CtorDecl[];
  line: number;
}

export interface Program {
  classes: ClassDecl[];
  /** Names used directly as an array index, like arr[i]; used to guess which variables are positions. */
  indexNames: Set<string>;
  /** Names declared as generic type parameters (T, E ...). They behave like Object. */
  typeParams: Set<string>;
}
