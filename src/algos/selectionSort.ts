import type { Algorithm } from '../core/types';
import { arrayLiteral, arrayProgram, lineFinder } from '../core/lines';
import { ArrayRec, swapWithTemp, v } from '../core/recorder';

const METHODS = `static void selectionSort(int[] arr) {
    int n = arr.length;
    for (int i = 0; i < n - 1; i++) {
        int minIdx = i;
        for (int j = i + 1; j < n; j++) {
            if (arr[j] < arr[minIdx]) {
                minIdx = j;
            }
        }
        int temp = arr[minIdx];
        arr[minIdx] = arr[i];
        arr[i] = temp;
    }
}`;

export const selectionSort: Algorithm = {
  id: 'selection-sort',
  name: 'Selection Sort',
  category: 'Sorting',
  summary: 'Find the smallest number in the unsorted part and move it to the front.',
  ideas: [
    'Split the array into a sorted part (left) and an unsorted part (right).',
    'Scan the unsorted part to find its smallest number.',
    'Swap that smallest number into the first unsorted position.',
    'The sorted part grows by one each round.',
  ],
  facts: [
    ['Best case', 'O(n²)'],
    ['Worst case', 'O(n²)'],
    ['Extra memory', 'O(1)'],
    ['Stable?', 'No'],
  ],
  view: 'array',
  legend: ['compare', 'min', 'swap', 'sorted'],
  input: { kind: 'array', defaultText: '29, 10, 14, 37, 13, 5, 21' },
  build(input) {
    const values = input.values;
    const n = values.length;
    const code = arrayProgram(
      'SelectionSort',
      [arrayLiteral(values), 'selectionSort(arr);', 'System.out.println(Arrays.toString(arr));'],
      METHODS,
    );
    const L = lineFinder(code);
    const r = new ArrayRec(values);

    r.step(L('int[] arr ='), `An unsorted array of ${n} numbers is created.`);
    r.step(L('selectionSort(arr);'), 'Call `selectionSort`. It sorts the array in place.');
    r.frames.push('selectionSort(arr)');
    r.step(L('int n = arr.length;'), `\`n\` stores the array length: ${n}.`, [v('n', n)]);

    for (let i = 0; i < n - 1; i++) {
      r.clear();
      r.ptr = {};
      r.point('i', i);
      r.mark(i, 'active');
      r.step(
        L('for (int i = 0'),
        `Round ${i + 1}: find the smallest number in positions ${i} to ${n - 1} and put it at position ${i}.`,
        [v('i', i)],
      );
      let minIdx = i;
      r.point('min', minIdx);
      r.mark(minIdx, 'min');
      r.step(L('int minIdx = i;'), `Guess that the smallest number is the first one, at index ${i} (${r.a(i)}).`, [
        v('i', i),
        v('minIdx', minIdx),
      ]);

      for (let j = i + 1; j < n; j++) {
        r.clear();
        r.point('j', j);
        r.mark(minIdx, 'min');
        r.mark(j, 'active');
        r.step(L('for (int j = i + 1'), `Check the next number, at index ${j}.`, [v('i', i), v('j', j), v('minIdx', minIdx)]);
        const smaller = r.a(j) < r.a(minIdx);
        r.mark(j, 'compare');
        r.step(
          L('if (arr[j] < arr[minIdx])'),
          `Is \`arr[${j}]\` (${r.a(j)}) < \`arr[minIdx]\` (${r.a(minIdx)})? ${smaller ? 'Yes, we found a new smallest number.' : 'No, keep the current smallest.'}`,
          [v('j', j), v('minIdx', minIdx)],
        );
        if (smaller) {
          minIdx = j;
          r.point('min', minIdx);
          r.clear();
          r.mark(minIdx, 'min');
          r.step(L('minIdx = j;'), `Remember index ${j} as the smallest so far.`, [v('j', j), v('minIdx', minIdx)]);
        }
      }

      r.clear();
      r.point('j', null);
      swapWithTemp(
        r,
        [L('int temp = arr[minIdx];'), L('arr[minIdx] = arr[i];'), L('arr[i] = temp;')],
        minIdx,
        i,
        'minIdx',
        'i',
        [v('i', i), v('minIdx', minIdx)],
      );
      r.clear();
      r.point('min', null);
      r.persist[i] = 'sorted';
    }
    r.frames.pop();
    r.sortedAll();
    r.printArray(L('System.out.println(Arrays.toString(arr));'), 'The sorted array is printed. Program finished.');
    return { code, steps: r.steps };
  },
};
