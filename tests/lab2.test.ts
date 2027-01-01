import { afterAll, describe, expect, it } from 'vitest';
import { runJava } from '../src/lab/interpreter';
import type { LiveState, LiveVisual, Step } from '../src/core/types';
import { cleanupReal, hasJdk, runReal } from './jdk';

function run(code: string, input = '') {
  const { steps } = runJava(code, input);
  const last = steps[steps.length - 1];
  return { out: last.out.join('\n'), steps, error: last.error };
}

const visuals = (s: Step): LiveVisual[] => (s.state as LiveState).visuals;
const kinds = (steps: Step[]): Set<string> => new Set(steps.flatMap((s) => visuals(s).map((v) => v.state.kind)));

interface Case {
  name: string;
  code: string;
  input?: string;
}

const CASES: Case[] = [
  {
    name: 'classes, constructors, this, static counters, toString and equals',
    code: `import java.util.*;
public class Main {
    static class Point {
        private final int x, y;
        static int created = 0;
        Point(int x, int y) { this.x = x; this.y = y; created++; }
        Point() { this(0, 0); }
        double dist(Point o) { int dx = x - o.x, dy = y - o.y; return Math.sqrt(dx * dx + dy * dy); }
        @Override public String toString() { return "(" + x + ", " + y + ")"; }
        @Override public boolean equals(Object o) {
            if (this == o) return true;
            if (!(o instanceof Point)) return false;
            Point p = (Point) o;
            return x == p.x && y == p.y;
        }
        @Override public int hashCode() { return Objects.hash(x, y); }
    }
    public static void main(String[] args) {
        Point a = new Point(3, 4), b = new Point(), c = new Point(3, 4);
        System.out.println(a + " " + b + " " + a.dist(b));
        System.out.println(a.equals(c) + " " + (a == c) + " " + a.equals(b));
        Set<Point> set = new HashSet<>();
        set.add(a); set.add(b); set.add(c);
        System.out.println(set.size() + " " + Point.created);
        Map<Point, String> names = new HashMap<>();
        names.put(a, "A");
        System.out.println(names.get(c) + " " + names.containsKey(b));
    }
}`,
  },
  {
    name: 'inheritance, abstract classes, interfaces, super and polymorphism',
    code: `public class Main {
    interface Shape { double area(); default String describe() { return name() + " with area " + String.format("%.2f", area()); } String name(); }
    static abstract class Base implements Shape {
        protected int id;
        static int next = 1;
        Base() { id = next++; System.out.println("Base created " + id); }
        public String name() { return getClass().getSimpleName() + "#" + id; }
    }
    static class Circle extends Base {
        double r;
        Circle(double r) { super(); this.r = r; System.out.println("Circle created"); }
        public double area() { return Math.PI * r * r; }
    }
    static class Square extends Base {
        double s;
        Square(double s) { this.s = s; }
        public double area() { return s * s; }
        public String name() { return "Square(" + super.name() + ")"; }
    }
    public static void main(String[] args) {
        Shape[] shapes = { new Circle(1.5), new Square(2) };
        for (Shape s : shapes) System.out.println(s.describe());
        Base b = (Base) shapes[1];
        System.out.println(b instanceof Square);
        System.out.println(shapes[0] instanceof Square);
    }
}`,
  },
  {
    name: 'inner classes reaching outer fields, linked list class and iteration',
    code: `public class Main {
    static class MyList {
        class Node { int val; Node next; Node(int v) { val = v; } }
        Node head; int size;
        void add(int v) {
            Node n = new Node(v);
            if (head == null) head = n;
            else { Node c = head; while (c.next != null) c = c.next; c.next = n; }
            size++;
        }
        void reverse() {
            Node prev = null, cur = head;
            while (cur != null) { Node nx = cur.next; cur.next = prev; prev = cur; cur = nx; }
            head = prev;
        }
        public String toString() {
            StringBuilder sb = new StringBuilder("[");
            for (Node c = head; c != null; c = c.next) { sb.append(c.val); if (c.next != null) sb.append(", "); }
            return sb.append("]").toString();
        }
    }
    public static void main(String[] args) {
        MyList l = new MyList();
        for (int i = 1; i <= 5; i++) l.add(i * i);
        System.out.println(l + " size=" + l.size);
        l.reverse();
        System.out.println(l);
    }
}`,
  },
  {
    name: 'exceptions: custom, finally order, nested try, rethrow, unwinding',
    code: `public class Main {
    static class AppException extends Exception {
        int code;
        AppException(String m, int code) { super(m); this.code = code; }
    }
    static void level3(int x) throws AppException {
        if (x == 0) throw new AppException("zero!", 42);
        if (x < 0) throw new IllegalArgumentException("negative: " + x);
        System.out.println("level3 ok " + x);
    }
    static void level2(int x) throws AppException {
        try { level3(x); System.out.println("level2 after"); }
        finally { System.out.println("level2 finally " + x); }
    }
    static int tricky() {
        try { return 1; } finally { System.out.println("tricky finally"); }
    }
    public static void main(String[] args) {
        for (int x : new int[]{5, 0, -3}) {
            try { level2(x); }
            catch (AppException e) { System.out.println("App " + e.getMessage() + " " + e.code); }
            catch (RuntimeException e) { System.out.println("Runtime " + e.getMessage() + " " + (e instanceof IllegalArgumentException)); }
            finally { System.out.println("main finally"); }
        }
        System.out.println(tricky());
        try { int[] a = new int[2]; a[2] = 1; } catch (ArrayIndexOutOfBoundsException | NullPointerException e) { System.out.println(e.getMessage()); }
        try { Object o = "s"; Integer i = (Integer) o; } catch (ClassCastException e) { System.out.println("CCE"); }
        try { try { throw new IllegalStateException("inner"); } finally { System.out.println("cleanup"); } }
        catch (Exception e) { System.out.println("outer caught " + e); }
        try { System.out.println(Integer.parseInt("12x")); } catch (NumberFormatException e) { System.out.println(e.getMessage()); }
        try { Object s = null; s.toString(); } catch (NullPointerException e) { System.out.println("NPE"); }
        try { System.out.println(10 / (args.length)); } catch (ArithmeticException e) { System.out.println(e); }
    }
}`,
  },
  {
    name: 'ArrayList and List methods',
    code: `import java.util.*;
public class Main {
    public static void main(String[] args) {
        List<Integer> nums = new ArrayList<>();
        for (int i : new int[]{5, 3, 8, 1, 9, 3}) nums.add(i);
        System.out.println(nums + " " + nums.size());
        nums.add(2, 100);
        nums.remove(Integer.valueOf(3));
        nums.remove(0);
        System.out.println(nums + " " + nums.indexOf(3) + " " + nums.contains(8) + " " + nums.get(1));
        nums.set(0, -1);
        Collections.sort(nums);
        System.out.println(nums + " max=" + Collections.max(nums) + " min=" + Collections.min(nums));
        nums.sort((a, b) -> b - a);
        System.out.println(nums);
        List<String> words = new ArrayList<>(Arrays.asList("pear", "fig", "banana", "kiwi"));
        words.sort(Comparator.comparing(String::length));
        System.out.println(words + " " + words.subList(1, 3));
        words.removeIf(w -> w.length() == 4);
        System.out.println(words + " " + String.join("-", words));
        int total = 0;
        for (int n : nums) total += n;
        System.out.println(total);
        List<Integer> copy = List.of(1, 2, 3);
        try { copy.add(4); } catch (UnsupportedOperationException e) { System.out.println("immutable"); }
        try { nums.get(10); } catch (IndexOutOfBoundsException e) { System.out.println(e.getMessage()); }
        try { for (Integer n : nums) if (n == 8) nums.remove(n); } catch (ConcurrentModificationException e) { System.out.println("CME"); }
    }
}`,
  },
  {
    name: 'Stack, Queue, Deque, LinkedList, ArrayDeque',
    code: `import java.util.*;
public class Main {
    public static void main(String[] args) {
        Stack<Integer> st = new Stack<>();
        st.push(1); st.push(2); st.push(3);
        System.out.println(st + " " + st.peek() + " " + st.pop() + " " + st.search(1) + " " + st.empty());
        Queue<String> q = new LinkedList<>();
        q.offer("a"); q.add("b"); q.offer("c");
        System.out.println(q + " " + q.peek() + " " + q.poll() + " " + q.size());
        Deque<Integer> dq = new ArrayDeque<>();
        dq.addFirst(1); dq.addLast(2); dq.push(0); dq.offerLast(3);
        System.out.println(dq + " " + dq.peekFirst() + " " + dq.peekLast() + " " + dq.pop() + " " + dq.pollLast());
        LinkedList<Integer> ll = new LinkedList<>(List.of(4, 5, 6));
        ll.addFirst(3); ll.removeLast(); ll.add(1, 99);
        System.out.println(ll + " " + ll.getFirst() + " " + ll.getLast() + " " + ll.indexOf(99));
        try { new Stack<Integer>().pop(); } catch (EmptyStackException e) { System.out.println("empty stack"); }
        try { new ArrayDeque<Integer>().removeFirst(); } catch (NoSuchElementException e) { System.out.println("no such element"); }
        System.out.println(new ArrayDeque<Integer>().poll() + " " + new LinkedList<Integer>().peek());
    }
}`,
  },
  {
    name: 'HashMap, HashSet, LinkedHashMap, TreeMap iteration order',
    code: `import java.util.*;
public class Main {
    public static void main(String[] args) {
        Map<String, Integer> m = new HashMap<>();
        String[] ws = "the quick brown fox jumps over the lazy dog the end".split(" ");
        for (String w : ws) m.merge(w, 1, Integer::sum);
        System.out.println(m);
        Map<Integer, String> im = new HashMap<>();
        for (int k : new int[]{100, 5, 33, 17, 64, 2, 48, 1000, 16, 31}) im.put(k, "v" + k);
        System.out.println(im);
        System.out.println(im.keySet() + " " + im.values());
        Set<String> hs = new HashSet<>(Arrays.asList("zebra", "apple", "mango", "kiwi", "banana", "cherry", "date", "elder", "fig", "grape", "honey", "iris", "jade"));
        System.out.println(hs);
        Map<String, Integer> lm = new LinkedHashMap<>();
        lm.put("z", 1); lm.put("a", 2); lm.put("m", 3); lm.put("a", 9);
        System.out.println(lm);
        TreeMap<String, Integer> tm = new TreeMap<>(m);
        System.out.println(tm + " " + tm.firstKey() + " " + tm.lastKey() + " " + tm.floorKey("g") + " " + tm.ceilingKey("g"));
        TreeSet<Integer> ts = new TreeSet<>(List.of(5, 1, 9, 3));
        System.out.println(ts + " " + ts.first() + " " + ts.last() + " " + ts.higher(3));
        for (Map.Entry<String, Integer> e : lm.entrySet()) System.out.print(e.getKey() + "=" + e.getValue() + ";");
        System.out.println();
        Map<String, List<Integer>> groups = new TreeMap<>();
        for (int i = 1; i <= 6; i++) groups.computeIfAbsent(i % 2 == 0 ? "even" : "odd", k -> new ArrayList<>()).add(i);
        System.out.println(groups + " " + m.getOrDefault("cat", 0) + " " + m.containsKey("fox") + " " + m.remove("dog") + " " + m.size());
        Map<Character, Integer> freq = new HashMap<>();
        for (char c : "mississippi".toCharArray()) freq.put(c, freq.getOrDefault(c, 0) + 1);
        System.out.println(freq);
    }
}`,
  },
  {
    name: 'PriorityQueue (natural, reverse, comparator) and heap order',
    code: `import java.util.*;
public class Main {
    public static void main(String[] args) {
        PriorityQueue<Integer> pq = new PriorityQueue<>();
        for (int v : new int[]{42, 17, 8, 23, 4, 15, 99, 1}) pq.add(v);
        System.out.println(pq + " " + pq.peek() + " " + pq.size());
        StringBuilder sb = new StringBuilder();
        while (!pq.isEmpty()) sb.append(pq.poll()).append(' ');
        System.out.println(sb.toString().trim());
        PriorityQueue<Integer> mx = new PriorityQueue<>(Collections.reverseOrder());
        mx.addAll(List.of(3, 9, 4, 7));
        System.out.println(mx + " " + mx.poll() + " " + mx);
        PriorityQueue<String> ps = new PriorityQueue<>((a, b) -> a.length() - b.length());
        ps.add("ccc"); ps.add("a"); ps.add("bb");
        System.out.println(ps.poll() + ps.poll() + ps.poll());
        mx.remove(4);
        System.out.println(mx);
    }
}`,
  },
  {
    name: 'generics, lambdas, functional interfaces and method references',
    code: `import java.util.*;
import java.util.function.*;
public class Main {
    static class Box<T extends Comparable<T>> {
        private T value;
        Box(T v) { value = v; }
        T get() { return value; }
        boolean bigger(Box<T> o) { return value.compareTo(o.value) > 0; }
    }
    interface Op { int apply(int a, int b); }
    static <T> void printAll(List<T> items) { for (T t : items) System.out.print(t + ";"); System.out.println(); }
    static int twice(Function<Integer, Integer> f, int x) { return f.apply(f.apply(x)); }
    public static void main(String[] args) {
        Box<Integer> a = new Box<>(5), b = new Box<>(3);
        System.out.println(a.bigger(b) + " " + a.get() + " " + new Box<>("pear").bigger(new Box<>("apple")));
        Op add = (x, y) -> x + y, mul = (x, y) -> { int r = x * y; return r; };
        System.out.println(add.apply(3, 4) + " " + mul.apply(3, 4));
        printAll(Arrays.asList(1, 2, 3));
        System.out.println(twice(x -> x * 3, 2));
        Supplier<String> sup = () -> "supplied";
        Predicate<String> empty = String::isEmpty;
        BiFunction<Integer, Integer, Integer> maxf = Math::max;
        System.out.println(sup.get() + " " + empty.test("") + " " + maxf.apply(3, 9));
        List<String> names = new ArrayList<>(List.of("bob", "alice", "dave"));
        names.forEach(n -> System.out.print(n.toUpperCase() + " "));
        System.out.println();
        int[] counter = {0};
        Runnable r = () -> counter[0]++;
        r.run(); r.run();
        System.out.println(counter[0]);
        names.sort(Comparator.comparing(String::length).thenComparing(Comparator.naturalOrder()));
        System.out.println(names);
    }
}`,
  },
  {
    name: 'StringBuilder, string switch, ternary, char math and text blocks of logic',
    code: `public class Main {
    static String grade(int s) { return s >= 90 ? "A" : s >= 80 ? "B" : "C"; }
    static String kind(String s) {
        switch (s) { case "a": case "e": return "vowel"; case "z": return "last"; default: return "other"; }
    }
    public static void main(String[] args) {
        StringBuilder sb = new StringBuilder("hello");
        sb.append(' ').append("world").append(42).append(1.5).insert(0, ">> ").reverse();
        System.out.println(sb + " " + sb.length());
        sb.setLength(5); sb.setCharAt(0, 'X'); sb.deleteCharAt(1);
        System.out.println(sb);
        System.out.println(grade(95) + grade(85) + grade(10) + kind("e") + kind("z") + kind("q"));
        String s = "Java";
        String r = "";
        for (int i = s.length() - 1; i >= 0; i--) r += s.charAt(i);
        System.out.println(r + " " + (char) (s.charAt(0) + 1) + " " + (s.charAt(0) + 1) + " " + s.compareTo("Jazz") + " " + "b".repeat(3));
        int day = 3;
        String name = switch (day) { case 1 -> "Mon"; case 2, 3 -> "Tue/Wed"; default -> "Other"; };
        System.out.println(name);
    }
}`,
  },
  {
    name: 'Random with a seed matches the JDK',
    code: `import java.util.*;
public class Main {
    public static void main(String[] args) {
        Random r = new Random(42);
        for (int i = 0; i < 5; i++) System.out.print(r.nextInt(100) + " ");
        System.out.println(r.nextInt() + " " + r.nextDouble() + " " + r.nextBoolean() + " " + r.nextInt(16) + " " + r.nextInt(5, 10));
        Random r2 = new Random(7);
        List<Integer> list = new ArrayList<>();
        for (int i = 0; i < 6; i++) list.add(r2.nextInt(1000));
        System.out.println(list);
    }
}`,
  },
  {
    name: 'Scanner reads the program input',
    input: '3\n10 20 30\nhello world\n4.5\n',
    code: `import java.util.*;
public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int n = sc.nextInt();
        int sum = 0;
        for (int i = 0; i < n; i++) sum += sc.nextInt();
        sc.nextLine();
        String line = sc.nextLine();
        double d = sc.nextDouble();
        System.out.println(sum + " [" + line + "] " + d + " " + sc.hasNext());
    }
}`,
  },
  {
    name: 'interface with static and default methods, static nested access, constants',
    code: `public class Main {
    interface Greeter { String PREFIX = "Hi "; String greet(String n); static Greeter polite() { return n -> PREFIX + "dear " + n; } default String twice(String n) { return greet(greet(n)); } }
    static class Yo implements Greeter { public String greet(String n) { return "Yo " + n; } }
    static final int MAX = 3;
    static int counter;
    static class Counter { static int total; int mine; void inc() { mine++; total++; counter++; } }
    public static void main(String[] args) {
        Greeter g = Greeter.polite();
        System.out.println(g.greet("Ann"));
        System.out.println(new Yo().twice("Bo"));
        Counter a = new Counter(), b = new Counter();
        for (int i = 0; i < MAX; i++) { a.inc(); if (i % 2 == 0) b.inc(); }
        System.out.println(a.mine + " " + b.mine + " " + Counter.total + " " + counter);
    }
}`,
  },
];

describe.skipIf(!hasJdk())('Phase 2 programs match the real JDK', () => {
  afterAll(cleanupReal);
  for (const c of CASES) {
    it(c.name, () => {
      const mine = run(c.code, c.input ?? '');
      expect(mine.error, mine.out).toBe(false);
      const expected = runReal(c.code, c.input ?? '');
      expect(mine.out + (expected.endsWith('\n') ? '\n' : '')).toBe(expected);
    }, 60_000);
  }
});

describe('Phase 2: crashes and messages', () => {
  it('an uncaught custom exception ends the program like Java', () => {
    const r = run(`public class Main {
      static class MyErr extends RuntimeException { MyErr(String m) { super(m); } }
      public static void main(String[] args) { System.out.println("start"); throw new MyErr("boom"); }
    }`);
    expect(r.error).toBe(true);
    expect(r.out).toBe('start\nException in thread "main" MyErr: boom');
  });
  it('explains null object access', () => {
    const r = run(`public class Main {
      static class Node { int v; Node next; }
      public static void main(String[] args) { Node n = new Node(); System.out.println(n.next.v); }
    }`);
    expect(r.out).toContain('NullPointerException');
    expect(r.out).toContain('"n.next" is null');
  });
  it('reports unknown classes and wrong constructor use clearly', () => {
    expect(run(`public class Main { public static void main(String[] a) { Foo f = new Foo(); } }`).out).toContain('cannot find symbol: class Foo');
    const r = run(`public class Main { static class A { A(int x) {} } public static void main(String[] a) { A x = new A(); } }`);
    expect(r.out).toContain('constructor A cannot be applied');
    expect(run(`public class Main { static abstract class A {} public static void main(String[] a) { new A(); } }`).out).toContain('abstract');
  });
  it('rejects things that are not supported yet with a helpful message', () => {
    expect(() => runJava(`public class Main { enum Color { RED } public static void main(String[] a) { } }`)).toThrow(/enum/);
    expect(() => runJava(`public class Main { public static void main(String[] a) { Thread t = new Thread(); } }`)).not.toThrow();
    expect(run(`public class Main { public static void main(String[] a) { Thread t = new Thread(); } }`).out).toContain('Threads');
  });
});

describe('Phase 2: the picture is drawn from the program', () => {
  it('draws a linked list built from the students own Node class', () => {
    const code = `public class Main {
      static class Node { int data; Node next; Node(int d) { data = d; } }
      public static void main(String[] args) {
        Node head = new Node(1);
        head.next = new Node(2);
        head.next.next = new Node(3);
        Node cur = head;
        while (cur != null) cur = cur.next;
      }
    }`;
    const { steps } = runJava(code);
    expect(kinds(steps).has('list')).toBe(true);
    const last3 = steps.find((s) => visuals(s).some((v) => v.state.kind === 'list' && v.state.nodes.length === 3));
    expect(last3).toBeTruthy();
    const list = visuals(last3!).find((v) => v.state.kind === 'list')!.state;
    if (list.kind !== 'list') throw new Error('expected a list');
    expect(list.nodes.map((n) => n.label)).toEqual(['1', '2', '3']);
    expect(list.head).toBe(list.nodes[0].id);
    const moving = steps.some((s) => visuals(s).some((v) => v.state.kind === 'list' && 'cur' in v.state.pointers));
    expect(moving).toBe(true);
  });
  it('draws a binary search tree', () => {
    const code = `public class Main {
      static class T { int val; T left, right; T(int v) { val = v; } }
      static T insert(T n, int v) { if (n == null) return new T(v); if (v < n.val) n.left = insert(n.left, v); else n.right = insert(n.right, v); return n; }
      public static void main(String[] args) { T root = null; for (int v : new int[]{5, 3, 8, 1, 4}) root = insert(root, v); }
    }`;
    const { steps } = runJava(code);
    expect(kinds(steps).has('tree')).toBe(true);
    const full = steps.filter((s) => visuals(s).some((v) => v.state.kind === 'tree' && v.state.nodes.length === 5));
    expect(full.length).toBeGreaterThan(0);
    const tree = visuals(full[full.length - 1]).find((v) => v.state.kind === 'tree')!.state;
    if (tree.kind !== 'tree') throw new Error('expected a tree');
    const root = tree.nodes.find((n) => n.id === tree.roots[0])!;
    expect(root.label).toBe('5');
    expect(tree.nodes.find((n) => n.id === root.left)!.label).toBe('3');
    expect(tree.nodes.find((n) => n.id === root.right)!.label).toBe('8');
  });
  it('draws collections: list, stack, queue, heap and map', () => {
    const code = `import java.util.*;
    public class Main { public static void main(String[] args) {
      List<Integer> list = new ArrayList<>(); list.add(1); list.add(2);
      Stack<Integer> st = new Stack<>(); st.push(7);
      Queue<Integer> q = new LinkedList<>(); q.add(4); q.poll();
      PriorityQueue<Integer> pq = new PriorityQueue<>(); pq.add(3); pq.add(1);
      Map<String, Integer> m = new HashMap<>(); m.put("a", 1);
    } }`;
    const { steps } = runJava(code);
    const ks = kinds(steps);
    expect(ks.has('seq')).toBe(true);
    expect(ks.has('map')).toBe(true);
    expect(ks.has('tree')).toBe(true); // the heap
    const modes = new Set(steps.flatMap((s) => visuals(s).flatMap((v) => (v.state.kind === 'seq' ? [v.state.mode] : []))));
    expect(modes.has('list')).toBe(true);
    expect(modes.has('stack')).toBe(true);
    expect(modes.has('queue')).toBe(true);
  });
  it('draws an array-based stack class with the top pointer', () => {
    const code = `public class Main {
      static class S { int[] data = new int[4]; int top = -1; void push(int x) { data[++top] = x; } }
      public static void main(String[] args) { S s = new S(); s.push(5); s.push(6); }
    }`;
    const { steps } = runJava(code);
    const last = steps[steps.length - 1];
    const arr = visuals(last).find((v) => v.state.kind === 'array')!.state;
    if (arr.kind !== 'array') throw new Error('expected an array');
    expect(arr.items.map((i) => i.v)).toEqual([5, 6, 0, 0]);
    expect(arr.pointers.some((p) => p.label === 'top' && p.index === 1)).toBe(true);
  });
  const treeLabels = (code: string): string[] => {
    const { steps } = runJava(code);
    let best: string[] = [];
    for (const s of steps) {
      for (const v of visuals(s)) if (v.state.kind === 'tree' && v.state.nodes.length > best.length) best = v.state.nodes.map((n) => n.label);
    }
    return best;
  };
  it('puts the stored value inside every tree node, whatever the node class looks like', () => {
    const shapes: { name: string; node: string; make: string; expect: string[] }[] = [
      { name: 'int val', node: 'int val; Node left, right; Node(int v) { val = v; }', make: 'new Node(%V%)', expect: ['5', '3', '8'] },
      { name: 'generic T', node: 'T data; Node<T> left, right; Node(T d) { data = d; }', make: 'new Node<>(%V%)', expect: ['5', '3', '8'] },
      { name: 'Integer field', node: 'Integer key; Node left, right; Node(Integer k) { key = k; }', make: 'new Node(%V%)', expect: ['5', '3', '8'] },
      { name: 'odd field name', node: 'int weirdName; Node left, right; Node(int w) { weirdName = w; }', make: 'new Node(%V%)', expect: ['5', '3', '8'] },
      { name: 'String and extra fields', node: 'String label; int count; Node left, right; Node(String l) { label = l; }', make: 'new Node("%S%")', expect: ['n5', 'n3', 'n8'] },
    ];
    for (const s of shapes) {
      const generic = s.name === 'generic T';
      const inst = (v: number): string => s.make.replace('%V%', String(v)).replace('%S%', 'n' + v);
      const code = `public class Main {
        static class Node${generic ? '<T>' : ''} { ${s.node} }
        public static void main(String[] args) {
          Node${generic ? '<Integer>' : ''} root = ${inst(5)};
          root.left = ${inst(3)};
          root.right = ${inst(8)};
        }
      }`;
      expect(treeLabels(code), s.name).toEqual(s.expect);
    }
  });
  it('tags both the running method and its caller when they use the same variable name', () => {
    const code = `public class Main {
      static class T { int v; T left, right; T(int v) { this.v = v; } }
      static void walk(T root) { if (root.left != null) walk(root.left); }
      public static void main(String[] args) {
        T root = new T(1); root.left = new T(2); root.left.left = new T(3);
        walk(root);
      }
    }`;
    const { steps } = runJava(code);
    const names = new Set<string>();
    for (const s of steps) for (const v of visuals(s)) if (v.state.kind === 'tree') Object.keys(v.state.pointers).forEach((k) => names.add(k));
    expect(names.has('root')).toBe(true);
    expect([...names].some((n) => n.startsWith('root ('))).toBe(true);
  });
  it('never draws more than three visuals at once', () => {
    const code = `import java.util.*;
    public class Main { public static void main(String[] args) {
      int[] a = {1, 2}; int[] b = {3, 4};
      List<Integer> l = new ArrayList<>(); Stack<Integer> s = new Stack<>(); Map<Integer, Integer> m = new HashMap<>();
      l.add(1); s.push(2); m.put(1, 2);
    } }`;
    const { steps } = runJava(code);
    expect(Math.max(...steps.map((s) => visuals(s).length))).toBeLessThanOrEqual(3);
  });
});
