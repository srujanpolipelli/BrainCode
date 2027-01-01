import type { ClassDecl, CtorDecl, FieldDecl, MethodDecl } from './ast';

/** What the interpreter knows about a class: written by the user, or one of the built-in exception classes. */
export interface ClassInfo {
  name: string;
  decl: ClassDecl | null;
  parent: ClassInfo | null;
  interfaces: ClassInfo[];
  isInterface: boolean;
  isAbstract: boolean;
  outer: ClassInfo | null;
  /** True when objects of this class can exist without an object of the outer class. */
  isStatic: boolean;
  builtin: boolean;
  /** Library interfaces such as Comparable or Runnable that the class declares. */
  libInterfaces: string[];
  methods: Map<string, MethodDecl[]>;
  ctors: CtorDecl[];
  instFields: FieldDecl[];
  statFields: FieldDecl[];
}

/** Built-in exception classes: name -> [parent, package]. */
export const EXCEPTIONS: Record<string, [string | null, string]> = {
  Throwable: [null, 'java.lang'],
  Exception: ['Throwable', 'java.lang'],
  Error: ['Throwable', 'java.lang'],
  RuntimeException: ['Exception', 'java.lang'],
  IllegalArgumentException: ['RuntimeException', 'java.lang'],
  IllegalStateException: ['RuntimeException', 'java.lang'],
  NumberFormatException: ['IllegalArgumentException', 'java.lang'],
  ArithmeticException: ['RuntimeException', 'java.lang'],
  NullPointerException: ['RuntimeException', 'java.lang'],
  ClassCastException: ['RuntimeException', 'java.lang'],
  UnsupportedOperationException: ['RuntimeException', 'java.lang'],
  NegativeArraySizeException: ['RuntimeException', 'java.lang'],
  IndexOutOfBoundsException: ['RuntimeException', 'java.lang'],
  ArrayIndexOutOfBoundsException: ['IndexOutOfBoundsException', 'java.lang'],
  StringIndexOutOfBoundsException: ['IndexOutOfBoundsException', 'java.lang'],
  ConcurrentModificationException: ['RuntimeException', 'java.util'],
  NoSuchElementException: ['RuntimeException', 'java.util'],
  InputMismatchException: ['NoSuchElementException', 'java.util'],
  EmptyStackException: ['RuntimeException', 'java.util'],
  IOException: ['Exception', 'java.io'],
  InterruptedException: ['Exception', 'java.lang'],
  CloneNotSupportedException: ['Exception', 'java.lang'],
  StackOverflowError: ['Error', 'java.lang'],
  OutOfMemoryError: ['Error', 'java.lang'],
  AssertionError: ['Error', 'java.lang'],
  MissingFormatArgumentException: ['IllegalArgumentException', 'java.util'],
  IllegalFormatConversionException: ['IllegalArgumentException', 'java.util'],
  UnknownFormatConversionException: ['IllegalArgumentException', 'java.util'],
};

export function emptyClass(name: string): ClassInfo {
  return {
    name, decl: null, parent: null, interfaces: [], isInterface: false, isAbstract: false, outer: null,
    isStatic: true, builtin: false, libInterfaces: [], methods: new Map(), ctors: [], instFields: [], statFields: [],
  };
}

/** True when `c` is `name` or inherits from / implements it. */
export function isSubclassOf(c: ClassInfo | null, name: string): boolean {
  for (let k: ClassInfo | null = c; k; k = k.parent) {
    if (k.name === name || k.libInterfaces.includes(name)) return true;
    if (k.interfaces.some((i) => isSubclassOf(i, name))) return true;
  }
  return false;
}

/** Name Java prints for an exception class: java.lang.ArithmeticException or just MyError. */
export function qualifiedName(c: ClassInfo): string {
  let k: ClassInfo | null = c;
  while (k && !k.builtin) k = k.parent;
  if (c.builtin) return `${EXCEPTIONS[c.name]?.[1] ?? 'java.lang'}.${c.name}`;
  return c.name;
}

/** Built-in library types and which supertypes they satisfy. */
export const LIB_SUPERTYPES: Record<string, string[]> = {
  ArrayList: ['List', 'Collection', 'Iterable', 'Object'],
  LinkedList: ['List', 'Queue', 'Deque', 'Collection', 'Iterable', 'Object'],
  Vector: ['List', 'Collection', 'Iterable', 'Object'],
  Stack: ['Vector', 'List', 'Collection', 'Iterable', 'Object'],
  ArrayDeque: ['Queue', 'Deque', 'Collection', 'Iterable', 'Object'],
  PriorityQueue: ['Queue', 'Collection', 'Iterable', 'Object'],
  ImmutableList: ['List', 'Collection', 'Iterable', 'Object'],
  HashMap: ['Map', 'Object'],
  LinkedHashMap: ['HashMap', 'Map', 'Object'],
  TreeMap: ['Map', 'SortedMap', 'NavigableMap', 'Object'],
  HashSet: ['Set', 'Collection', 'Iterable', 'Object'],
  LinkedHashSet: ['HashSet', 'Set', 'Collection', 'Iterable', 'Object'],
  TreeSet: ['Set', 'SortedSet', 'NavigableSet', 'Collection', 'Iterable', 'Object'],
  StringBuilder: ['CharSequence', 'Object'],
  Scanner: ['Object'],
  Random: ['Object'],
  Entry: ['Object'],
};

/** Types the program may name: declared types that are known library classes or interfaces. */
export const LIB_TYPES = new Set<string>([
  ...Object.keys(LIB_SUPERTYPES),
  'List', 'Collection', 'Iterable', 'Queue', 'Deque', 'Map', 'Set', 'SortedMap', 'SortedSet', 'NavigableMap', 'NavigableSet',
  'CharSequence', 'Object', 'Comparable', 'Comparator', 'Runnable', 'Function', 'BiFunction', 'Predicate', 'BiPredicate',
  'Consumer', 'BiConsumer', 'Supplier', 'UnaryOperator', 'BinaryOperator', 'IntBinaryOperator', 'IntPredicate', 'IntFunction',
  'IntUnaryOperator', 'ToIntFunction', 'String', 'Integer', 'Long', 'Double', 'Boolean', 'Character', 'Number',
]);

export const FUNCTIONAL_TYPES = new Set([
  'Comparator', 'Runnable', 'Function', 'BiFunction', 'Predicate', 'BiPredicate', 'Consumer', 'BiConsumer', 'Supplier',
  'UnaryOperator', 'BinaryOperator', 'IntBinaryOperator', 'IntPredicate', 'IntFunction', 'IntUnaryOperator', 'ToIntFunction',
]);
