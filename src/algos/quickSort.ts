import type { Algorithm } from '../core/types';
import { arrayLiteral, arrayProgram, lineFinder } from '../core/lines';
import { ArrayRec, swapWithTemp, v } from '../core/recorder';

const METHODS = `static void quickSort(int[] arr, int low, int high) {
    if (low < high) {
        int p = partition(arr, low, high);
        quickSort(arr, low, p - 1);
        quickSort(arr, p + 1, high);
    }
}

static int partition(int[] arr, int low, int high) {
    int pivot = arr[high];
    int i = low - 1;
    for (int j = low; j < high; j++) {
        if (arr[j] < pivot) {
            i++;
            int temp = arr[i];
            arr[i] = arr[j];
            arr[j] = temp;
        }
    }
    int temp = arr[i + 1];
    arr[i + 1] = arr[high];
    arr[high] = temp;
    return i + 1;
}`;

export const quickSort: Algorithm = {
  id: 'quick-sort',
  name: 'Quick Sort',
  category: 'Sorting',
  summary: 'Pick a pivot, move smaller numbers to its left and bigger ones to its right, then repeat on each side.',
  ideas: [
    'Choose a pivot (here: the last number of the piece).',
    'Partition: move every number smaller than the pivot to the left side.',
    'Put the pivot between the two sides. It is now in its final position.',
    'Repeat the same idea on the left and right pieces (recursion).',
  ],
  facts: [
    ['Best case', 'O(n log n)'],
    ['Worst case', 'O(n²)'],
    ['Extra memory', 'O(log n)'],
    ['Stable?', 'No'],
  ],
  view: 'array',
  legend: ['pivot', 'compare', 'swap', 'sorted', 'range'],
  input: { kind: 'array', defaultText: '10, 80, 30, 90, 40, 50, 70' },
  build(input) {
    const values = input.values;
    const n = values.length;
    const code = arrayProgram(
      'QuickSort',
      [arrayLiteral(values), 'quickSort(arr, 0, arr.length - 1);', 'System.out.println(Arrays.toString(arr));'],
      METHODS,
    );
    const L = lineFinder(code);
    const r = new ArrayRec(values);

    const partition = (low: number, high: number): number => {
      r.frames.push(`partition(arr, ${low}, ${high})`);
      const S = (line: number, note: string, vars: [string, string][] = []) => {
        r.range = [low, high];
        r.mark(high, 'pivot');
        r.step(line, note, vars);
      };
      const pivot = r.a(high);
      r.clear();
      r.ptr = {};
      S(
        L('int pivot = arr[high];'),
        `Choose the last number of this piece as the pivot: ${pivot}. Everything smaller than ${pivot} will go to its left.`,
        [v('low', low), v('high', high), v('pivot', pivot)],
      );
      let i = low - 1;
      r.point('i', i);
      S(L('int i = low - 1;'), `\`i\` marks the end of the "smaller than pivot" area. It starts just before the piece (index ${i}).`, [
        v('i', i),
        v('pivot', pivot),
      ]);
      for (let j = low; j < high; j++) {
        r.clear();
        r.point('j', j);
        r.mark(j, 'active');
        S(L('for (int j = low; j < high; j++)'), `Look at index ${j}.`, [v('i', i), v('j', j), v('pivot', pivot)]);
        const less = r.a(j) < pivot;
        r.mark(j, 'compare');
        S(
          L('if (arr[j] < pivot)'),
          `Is \`arr[${j}]\` (${r.a(j)}) < pivot (${pivot})? ${less ? 'Yes, it belongs on the left side.' : 'No, it can stay where it is (right side).'}`,
          [v('i', i), v('j', j), v('pivot', pivot)],
        );
        if (less) {
          i++;
          r.point('i', i);
          S(L('i++;'), `Grow the "smaller" area by one: \`i\` becomes ${i}.`, [v('i', i), v('j', j)]);
          r.range = [low, high];
          swapWithTemp(
            r,
            [L('int temp = arr[i];'), L('arr[i] = arr[j];'), L('arr[j] = temp;')],
            i,
            j,
            'i',
            'j',
            [v('i', i), v('j', j)],
            [[high, 'pivot']],
          );
        }
      }
      r.clear();
      r.point('j', null);
      const p = i + 1;
      r.mark(p, 'swap');
      swapWithTemp(
        r,
        [L('int temp = arr[i + 1];'), L('arr[i + 1] = arr[high];'), L('arr[high] = temp;')],
        p,
        high,
        'i + 1',
        'high',
        [v('i', i), v('pivot', pivot)],
      );
      r.clear();
      r.persist[p] = 'sorted';
      r.point('i', null);
      r.range = [low, high];
      r.step(L('return i + 1;'), `The pivot ${pivot} is now at index ${p}. Everything left of it is smaller, everything right is bigger. It will never move again.`, [
        v('p', p),
      ]);
      r.frames.pop();
      return p;
    };

    const sort = (low: number, high: number) => {
      r.frames.push(`quickSort(arr, ${low}, ${high})`);
      const S = (line: number, note: string, vars: [string, string][] = []) => {
        r.range = low <= high ? [low, high] : null;
        r.step(line, note, vars);
      };
      r.clear();
      r.ptr = {};
      const go = low < high;
      S(
        L('if (low < high)'),
        go
          ? `The piece from index ${low} to ${high} has more than 1 number, so partition it.`
          : low === high
            ? 'This piece has only 1 number, so it is already in its final place. Nothing to do.'
            : 'This piece is empty. Nothing to do.',
        [v('low', low), v('high', high)],
      );
      if (!go) {
        if (low === high) r.persist[low] = 'sorted';
        r.frames.pop();
        return;
      }
      S(L('int p = partition(arr, low, high);'), 'Partition the piece around a pivot. The method returns the pivot\'s final index.', [
        v('low', low),
        v('high', high),
      ]);
      const p = partition(low, high);
      S(L('quickSort(arr, low, p - 1);'), `Sort the left side (index ${low} to ${p - 1}).`, [v('p', p)]);
      sort(low, p - 1);
      S(L('quickSort(arr, p + 1, high);'), `Now sort the right side (index ${p + 1} to ${high}).`, [v('p', p)]);
      sort(p + 1, high);
      r.frames.pop();
    };

    r.step(L('int[] arr ='), `An unsorted array of ${n} numbers is created.`);
    r.step(L('quickSort(arr, 0, arr.length - 1);'), 'Call `quickSort` on the whole array (index 0 to the last index).');
    sort(0, n - 1);
    r.sortedAll();
    r.printArray(L('System.out.println(Arrays.toString(arr));'), 'All pivots are in place, so the array is sorted. Program finished.');
    return { code, steps: r.steps };
  },
};
