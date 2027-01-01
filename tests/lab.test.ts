import { afterAll, describe, expect, it } from 'vitest';
import { EXAMPLES } from '../src/lab/examples';
import { runJava } from '../src/lab/interpreter';
import { CompileError } from '../src/lab/lexer';
import type { ArrayState, LiveState, Step } from '../src/core/types';
import { cleanupReal, hasJdk, runReal } from './jdk';

/** Runs a program and returns what it printed (all lines joined), plus whether it ended in an error step. */
function run(code: string, input = '') {
  const { steps } = runJava(code, input);
  const last = steps[steps.length - 1];
  return { out: last.out.join('\n'), steps, error: last.error };
}

const wrap = (body: string, extra = '') => `public class Main {\n${extra}\n    public static void main(String[] args) {\n${body}\n    }\n}\n`;

const arraysOf = (s: Step): ArrayState[] =>
  (s.state as LiveState).visuals.filter((v) => v.state.kind === 'array').map((v) => v.state as ArrayState);

describe('Java interpreter: language basics', () => {
  it('does int math like Java (integer division, overflow, remainder, casts)', () => {
    const r = run(wrap(`
      System.out.println(7 / 2);
      System.out.println(-7 / 2);
      System.out.println(-7 % 3);
      System.out.println(7 / 2.0);
      System.out.println(Integer.MAX_VALUE + 1);
      System.out.println((int) 3.99);
      System.out.println((int) -3.99);
      System.out.println((double) 1 / 4);
      System.out.println(10 * 1000000000);
      System.out.println(1 << 31);
      System.out.println(-8 >> 1);
      System.out.println(-8 >>> 28);
      System.out.println(5 & 3 | 8 ^ 2);
    `));
    expect(r.out).toBe(['3', '-3', '-1', '3.5', '-2147483648', '3', '-3', '0.25', '1410065408', '-2147483648', '-4', '15', '11'].join('\n'));
  });

  it('handles chars and strings', () => {
    const r = run(wrap(`
      char c = 'a';
      c++;
      System.out.println(c);
      System.out.println(c + 1);
      System.out.println((char) (c + 1));
      System.out.println("x" + 1 + 2);
      System.out.println(1 + 2 + "x");
      String s = "Hello";
      System.out.println(s.length() + " " + s.charAt(1) + " " + s.substring(1, 3) + " " + s.indexOf('l') + " " + s.toUpperCase());
      System.out.println(s.equals("Hello") + " " + "b".compareTo("a"));
    `));
    expect(r.out).toBe(['b', '99', 'c', 'x12', '3x', '5 e el 2 HELLO', 'true 1'].join('\n'));
  });

  it('supports loops, break, continue, switch, ternary and do-while', () => {
    const r = run(wrap(`
      int total = 0;
      for (int i = 0; i < 10; i++) {
        if (i % 2 == 0) continue;
        if (i > 7) break;
        total += i;
      }
      System.out.println(total);
      int n = 0;
      do { n += 3; } while (n < 10);
      System.out.println(n);
      for (int d = 1; d <= 3; d++) {
        switch (d) {
          case 1: System.out.println("one");
          case 2: System.out.println("two"); break;
          default: System.out.println("other");
        }
      }
      System.out.println(n > 5 ? "big" : "small");
    `));
    expect(r.out).toBe(['16', '12', 'one', 'two', 'two', 'other', 'big'].join('\n'));
  });

  it('supports 2D arrays, for-each, static fields and method overloading', () => {
    const r = run(`
public class Main {
    static int calls = 0;
    static int add(int a, int b) { calls++; return a + b; }
    static double add(double a, double b) { calls++; return a + b; }
    public static void main(String[] args) {
        int[][] grid = new int[3][4];
        for (int i = 0; i < 3; i++) for (int j = 0; j < 4; j++) grid[i][j] = i * j;
        int sum = 0;
        for (int[] row : grid) for (int v : row) sum += v;
        System.out.println(sum);
        System.out.println(add(1, 2) + " " + add(1.5, 2));
        System.out.println(calls);
        int[][] jag = {{1}, {2, 3}, {4, 5, 6}};
        System.out.println(jag[2].length + " " + jag[1][1]);
    }
}`);
    expect(r.out).toBe(['18', '3 3.5', '2', '3 3'].join('\n'));
  });

  it('formats printf and doubles like Java', () => {
    const r = run(wrap(`
      System.out.printf("%d items, %.2f avg, %s%n", 3, 2.0 / 3, "ok");
      System.out.println(1.0 / 3);
      System.out.println(100.0);
      System.out.println(1e10);
      System.out.println(0.1 + 0.2);
      System.out.println(String.format("%5d|%-5d|%05d", 42, 42, 42));
    `));
    expect(r.out).toBe(['3 items, 0.67 avg, ok', '0.3333333333333333', '100.0', '1.0E10', '0.30000000000000004', '   42|42   |00042'].join('\n'));
  });
});

describe('Java interpreter: errors behave like Java', () => {
  it('reports ArrayIndexOutOfBoundsException and stops', () => {
    const r = run(EXAMPLES.find((e) => e.id === 'crash')!.code);
    expect(r.error).toBe(true);
    expect(r.out).toContain('java.lang.ArrayIndexOutOfBoundsException: Index 3 out of bounds for length 3');
  });
  it('reports division by zero, null pointers and negative sizes', () => {
    expect(run(wrap('int z = 0; System.out.println(5 / z);')).out).toContain('ArithmeticException: / by zero');
    expect(run(wrap('String s = null; System.out.println(s.length());')).out).toContain('NullPointerException');
    expect(run(wrap('int[] a = new int[-1];')).out).toContain('NegativeArraySizeException: -1');
  });
  it('turns runaway recursion into StackOverflowError', () => {
    const r = run(wrap('f(1);', 'static int f(int n) { return f(n + 1) + 1; }'));
    expect(r.out).toContain('StackOverflowError');
  });
  it('stops endless loops instead of freezing', () => {
    const r = run(wrap('int i = 0; while (true) { i++; }'));
    expect(r.error).toBe(true);
    expect(r.steps.length).toBeLessThanOrEqual(3001);
  });
  it('refuses code Java would refuse (lossy conversion, missing variable)', () => {
    expect(run(wrap('int x = 3.5;')).out).toContain('lossy conversion');
    expect(run(wrap('System.out.println(y);')).out).toContain('cannot find symbol');
    expect(run(wrap('int x; System.out.println(x);')).out).toContain('might not have been initialized');
  });
  it('rejects syntax errors and unsupported features with a line number and a clear message', () => {
    const syntax = () => runJava(wrap('int x = 5\nint y = 6;'));
    expect(syntax).toThrow(CompileError);
    try {
      syntax();
    } catch (e) {
      expect((e as CompileError).message).toContain("Expected ';'");
      expect((e as CompileError).line).toBe(3);
    }
    expect(run(wrap('Stream<Integer> s = null;')).out).toContain('Streams');
    expect(() => runJava(wrap('Dog d = new Dog();'))).not.toThrow();
    expect(run(wrap('Dog d = new Dog();')).out).toContain('cannot find symbol: class Dog');
    expect(() => runJava('public class Main { }')).toThrow(/main/);
  });
});

describe('Live picture', () => {
  it('draws the array, marks reads and writes, and shows index variables as pointers', () => {
    const { steps } = runJava(EXAMPLES.find((e) => e.id === 'bubble')!.code);
    const withArray = steps.filter((s) => arraysOf(s).length > 0);
    expect(withArray.length).toBeGreaterThan(20);
    const swapStep = steps.find((s) => arraysOf(s).some((a) => Object.values(a.marks).includes('swap')));
    expect(swapStep).toBeTruthy();
    const ptr = steps.find((s) => arraysOf(s).some((a) => a.pointers.some((p) => p.label === 'j')));
    expect(ptr).toBeTruthy();
    const ids = new Set(steps.flatMap((s) => (s.state as LiveState).visuals.map((v) => v.id)));
    expect(ids.size).toBe(1);
  });
  it('shows the helper array of merge sort next to the main one', () => {
    const { steps } = runJava(EXAMPLES.find((e) => e.id === 'merge')!.code);
    expect(steps.some((s) => arraysOf(s).length === 2)).toBe(true);
  });
  it('has no visual for programs without an array and keeps scalars in vars', () => {
    const { steps } = runJava(EXAMPLES.find((e) => e.id === 'factorial')!.code);
    expect(steps.every((s) => (s.state as LiveState).visuals.length === 0)).toBe(true);
    expect(steps.some((s) => s.stack.length > 3)).toBe(true);
  });
  it('every step of every example points at a real line of the source', () => {
    for (const ex of EXAMPLES) {
      const { code, steps } = runJava(ex.code);
      const lines = code.split('\n').length;
      for (const s of steps) {
        expect(s.line, ex.id).toBeGreaterThanOrEqual(0);
        expect(s.line, ex.id).toBeLessThan(lines);
        expect(s.note.length).toBeGreaterThan(0);
      }
    }
  });
});

const EXTRA: { name: string; code: string }[] = [
  {
    name: 'mixed numeric work',
    code: wrap(`
      long big = 1L << 40;
      System.out.println(big);
      double avg = (1 + 2 + 4) / 3.0;
      System.out.println(avg);
      int x = 17;
      x *= 2.5;
      System.out.println(x);
      short s = 10; byte b = 3;
      System.out.println(s * b);
      System.out.println(Math.max(3, 7) + " " + Math.abs(-4.5) + " " + Math.pow(2, 10) + " " + Math.sqrt(144) + " " + Math.round(2.5) + " " + Math.floor(-1.5));
      System.out.println(Integer.parseInt("123") + Integer.toBinaryString(10));
      System.out.println(Character.isDigit('7') + " " + Character.toUpperCase('q') + " " + (int) 'A');
    `),
  },
  {
    name: 'string processing',
    code: `import java.util.Arrays;
public class Main {
    public static void main(String[] args) {
        String text = "  the quick brown fox  ";
        String t = text.trim();
        String[] words = t.split(" ");
        System.out.println(words.length + " " + words[2]);
        for (int i = words.length - 1; i >= 0; i--) System.out.print(words[i] + (i > 0 ? "-" : "\\n"));
        System.out.println(t.replace('o', '0') + " " + t.indexOf("quick") + " " + t.lastIndexOf('o') + " " + t.contains("fox"));
        char[] cs = t.toCharArray();
        Arrays.sort(cs);
        System.out.println(String.valueOf(cs).trim());
    }
}`,
  },
  {
    name: 'arrays utilities and copy semantics',
    code: `import java.util.Arrays;
public class Main {
    public static void main(String[] args) {
        int[] a = {5, 3, 9, 1};
        int[] b = a;
        int[] c = Arrays.copyOf(a, 6);
        b[0] = 100;
        Arrays.sort(a);
        System.out.println(Arrays.toString(a) + Arrays.toString(c));
        System.out.println(Arrays.binarySearch(a, 9));
        int[] d = new int[5];
        Arrays.fill(d, 7);
        System.arraycopy(a, 0, d, 1, 3);
        System.out.println(Arrays.toString(d));
        double[] w = {1.5, 2.5};
        System.out.println(Arrays.toString(w) + Arrays.toString(new String[]{"x", "y"}) + Arrays.toString(new boolean[2]));
    }
}`,
  },
  {
    name: 'recursion with arrays and statics',
    code: `public class Main {
    static int[] memo = new int[20];
    static int fibm(int n) {
        if (n < 2) return n;
        if (memo[n] != 0) return memo[n];
        memo[n] = fibm(n - 1) + fibm(n - 2);
        return memo[n];
    }
    static void hanoi(int n, char from, char to, char via) {
        if (n == 0) return;
        hanoi(n - 1, from, via, to);
        System.out.println("move " + n + " " + from + "->" + to);
        hanoi(n - 1, via, to, from);
    }
    static int gcd(int a, int b) { return b == 0 ? a : gcd(b, a % b); }
    public static void main(String[] args) {
        System.out.println(fibm(15) + " " + gcd(84, 36));
        hanoi(3, 'A', 'C', 'B');
    }
}`,
  },
  {
    name: 'quick sort and 2D grid',
    code: `import java.util.Arrays;
public class Main {
    static void qs(int[] a, int lo, int hi) {
        if (lo >= hi) return;
        int p = a[hi], i = lo - 1;
        for (int j = lo; j < hi; j++) if (a[j] < p) { i++; int t = a[i]; a[i] = a[j]; a[j] = t; }
        int t = a[i + 1]; a[i + 1] = a[hi]; a[hi] = t;
        qs(a, lo, i);
        qs(a, i + 2, hi);
    }
    public static void main(String[] args) {
        int[] a = {9, 4, 7, 3, 8, 1, 6, 2, 5};
        qs(a, 0, a.length - 1);
        System.out.println(Arrays.toString(a));
        int[][] g = new int[3][3];
        int k = 1;
        for (int[] row : g) for (int c = 0; c < row.length; c++) row[c] = k++;
        System.out.println(Arrays.deepToString(g));
        long f = 1;
        for (int n = 2; n <= 15; n++) f *= n;
        System.out.println(f);
    }
}`,
  },
];

describe.skipIf(!hasJdk())('matches the real JDK', () => {
  afterAll(cleanupReal);
  const cases = [...EXAMPLES.filter((e) => e.id !== 'crash').map((e) => ({ name: e.name, code: e.code })), ...EXTRA];
  for (const c of cases) {
    it(c.name, () => {
      const mine = run(c.code);
      expect(mine.error, mine.out).toBe(false);
      const expected = runReal(c.code);
      expect(mine.out + (expected.endsWith('\n') ? '\n' : '')).toBe(expected);
    }, 60_000);
  }
});
