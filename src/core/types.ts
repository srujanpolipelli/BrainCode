/** Colour/meaning of a bar in the array view. */
export type Mark =
  | 'compare'
  | 'swap'
  | 'sorted'
  | 'pivot'
  | 'found'
  | 'active'
  | 'min'
  | 'dim'
  | 'range'
  | 'lift';

export interface Item {
  /** Stable id so a bar can slide to a new position when swapped. */
  id: number;
  v: number;
  /** Text shown above the bar when it differs from the number (chars, decimals). */
  label?: string;
}

export interface ArrayState {
  kind: 'array';
  items: Item[];
  /** Mark per array index. */
  marks: Record<number, Mark>;
  pointers: { label: string; index: number }[];
  /** Optional second row, used for the temp[] array in merge sort. */
  aux?: { title: string; cells: (number | null)[]; hl: number | null };
}

export type Flash = { index: number; type: 'push' | 'pop' | 'peek' | 'error' } | null;

export interface StackState {
  kind: 'stack';
  /** Raw contents of the backing int[] (null = never written). */
  data: (number | null)[];
  top: number;
  flash: Flash;
}

export interface QueueState {
  kind: 'queue';
  data: (number | null)[];
  front: number;
  rear: number;
  size: number;
  flash: Flash;
}

export interface ListNodeState {
  id: number;
  v: number;
  /** Text shown in the node when it is not a plain number. */
  label?: string;
  next: number | null;
  /** Column used when the node is not reachable from head (new or removed). */
  slot: number;
  removed: boolean;
}

export interface ListState {
  kind: 'list';
  nodes: ListNodeState[];
  head: number | null;
  /** Named references such as cur or node. null means the reference is null. */
  pointers: Record<string, number | null>;
  found: number | null;
  /** Text of the first box, "head" by default. */
  headLabel?: string;
}

export interface TreeNodeState {
  id: number;
  label: string;
  left: number | null;
  right: number | null;
}

export interface TreeState {
  kind: 'tree';
  nodes: TreeNodeState[];
  /** Roots to draw, the main tree first. Further roots are unattached nodes. */
  roots: number[];
  /** Named references such as root or cur. null means the reference is null. */
  pointers: Record<string, number | null>;
  /** Nodes touched in this step. */
  hl: number[];
}

/** An ArrayList, Stack, Queue or Deque drawn as a row (or column) of boxes. */
export interface SeqState {
  kind: 'seq';
  mode: 'list' | 'stack' | 'queue' | 'deque';
  cells: string[];
  hl: Record<number, 'read' | 'write'>;
  /** Real size, which can be larger than the number of cells drawn. */
  total: number;
}

/** A HashMap, TreeMap, HashSet and so on. */
export interface MapState {
  kind: 'map';
  mode: 'hash' | 'tree' | 'linked';
  isSet: boolean;
  entries: { key: string; value: string; bucket: number }[];
  /** Index into `entries` of the entry touched in this step. */
  hl: number | null;
  size: number;
  /** Number of buckets of a hash table. */
  cap: number;
}

export type LiveVisualState = ArrayState | ListState | TreeState | SeqState | MapState;

export interface LiveVisual {
  /** Stable id: the same structure keeps the same id from step to step. */
  id: string;
  title: string;
  state: LiveVisualState;
}

/** Picture for a program the user typed: BrainCode picks what to draw automatically. */
export interface LiveState {
  kind: 'live';
  /** Arrays, linked lists, trees, collections and maps found in the program, at most three. */
  visuals: LiveVisual[];
  /** Explanation shown when something could not be drawn. */
  message: string;
  /** Variables of the running method, drawn as cards when there is nothing else to draw. */
  vars: [string, string][];
}

export type VizState = ArrayState | StackState | QueueState | ListState | LiveState | TreeState | SeqState | MapState;
export type ViewKind = VizState['kind'];

export interface Step {
  /** 0-based line index into the Java source. */
  line: number;
  /** Plain-English explanation. Use `backticks` for code. */
  note: string;
  vars: [string, string][];
  state: VizState;
  /** Method calls currently active, outermost first. */
  stack: string[];
  /** Everything printed so far. */
  out: string[];
  error: boolean;
}

export interface Op {
  name: string;
  arg?: number;
}

export interface ParsedInput {
  values: number[];
  target?: number;
  ops?: Op[];
}

export interface BuildResult {
  code: string;
  steps: Step[];
  /** Optional message shown near the inputs, e.g. "we sorted your input". */
  notice?: string;
}

export interface OpSpec {
  name: string;
  arg: boolean;
  hint: string;
}

export type InputSpec =
  | { kind: 'array'; defaultText: string }
  | { kind: 'search'; defaultText: string; defaultTarget: number }
  | { kind: 'ops'; defaultText: string; ops: OpSpec[] };

export type Category = 'Searching' | 'Sorting' | 'Data Structures';

export interface Algorithm {
  id: string;
  name: string;
  category: Category;
  summary: string;
  /** Short "key idea" bullets for beginners. */
  ideas: string[];
  facts: [string, string][];
  view: ViewKind;
  /** Which colour meanings to show in the legend (array view). */
  legend: Mark[];
  input: InputSpec;
  build(input: ParsedInput): BuildResult;
}
