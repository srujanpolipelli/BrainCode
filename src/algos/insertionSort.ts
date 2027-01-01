import type { Algorithm } from '../core/types';
import { arrayLiteral, arrayProgram, lineFinder } from '../core/lines';
import { ArrayRec, v } from '../core/recorder';

const METHODS = `static void insertionSort(int[] arr) {
    for (int i = 1; i < arr.length; i++) {
        int key = arr[i];
        int j = i - 1;
        while (j >= 0 && arr[j] > key) {
            arr[j + 1] = arr[j];
            j--;
        }
        arr[j + 1] = key;
    }
}`;

export const insertionSort: Algorithm = {
  id: 'insertion-sort',
  name: 'Insertion Sort',
  category: 'Sorting',
  summary: 'Take the next number and slide it left into its correct place, like sorting playing cards in your hand.',
  ideas: [
    'The left part of the array is always sorted.',
    'Pick up the next number (the "key").',
    'Shift bigger numbers one step to the right to make room.',
    'Drop the key into the gap.',
  ],
  facts: [
    ['Best case', 'O(n)'],
    ['Worst case', 'O(n²)'],
    ['Extra memory', 'O(1)'],
    ['Stable?', 'Yes'],
  ],
  view: 'array',
  legend: ['lift', 'compare', 'sorted'],
  input: { kind: 'array', defaultText: '12, 5, 9, 3, 15, 1, 7' },
  build(input) {
    const values = input.values;
    const n = values.length;
    const code = arrayProgram(
      'InsertionSort',
      [arrayLiteral(values), 'insertionSort(arr);', 'System.out.println(Arrays.toString(arr));'],
      METHODS,
    );
    const L = lineFinder(code);
    const r = new ArrayRec(values);

    r.persist[0] = 'sorted';
    r.step(L('int[] arr ='), `An unsorted array of ${n} numbers is created.`);
    r.step(
      L('insertionSort(arr);'),
      'Call `insertionSort`. We treat the first number as a sorted list of size 1 and insert the others one by one.',
    );
    r.frames.push('insertionSort(arr)');

    for (let i = 1; i < n; i++) {
      r.clear();
      r.ptr = {};
      r.point('i', i);
      for (let k = 0; k <= i; k++) r.persist[k] = 'sorted';
      r.step(
        L('for (int i = 1'),
        `Next number to insert: the one at index ${i}. Everything left of it is already sorted.`,
        [v('i', i)],
      );
      const key = r.a(i);
      r.lifted = r.items[i].id;
      r.step(L('int key = arr[i];'), `Pick up ${key} and hold it in \`key\`. It leaves a gap that we can shift numbers into.`, [
        v('i', i),
        v('key', key),
      ]);
      let j = i - 1;
      r.point('j', j);
      r.step(L('int j = i - 1;'), `\`j\` starts at the last sorted number, index ${j}.`, [v('i', i), v('key', key), v('j', j)]);

      for (;;) {
        r.clear();
        r.point('j', j);
        const go = j >= 0 && r.a(j) > key;
        if (j >= 0) r.mark(j, 'compare');
        r.step(
          L('while (j >= 0 && arr[j] > key)'),
          j < 0
            ? 'We ran off the left end (`j < 0`), so the key belongs at the very front.'
            : go
              ? `Is \`arr[${j}]\` (${r.a(j)}) > key (${key})? Yes, it is bigger, so it must move right.`
              : `Is \`arr[${j}]\` (${r.a(j)}) > key (${key})? No. This is the right place to stop.`,
          [v('key', key), v('j', j)],
        );
        if (!go) break;
        r.swap(j, j + 1); // the lifted key sits at j + 1, so this slides the bigger number right and the gap left
        r.clear();
        r.mark(j + 1, 'compare');
        r.step(L('arr[j + 1] = arr[j];'), `Shift ${r.a(j + 1)} one step to the right. The gap moves one step left.`, [
          v('key', key),
          v('j', j),
        ]);
        j--;
        r.point('j', j);
        r.clear();
        r.step(L('j--;'), `Move \`j\` left to index ${j}.`, [v('key', key), v('j', j)]);
      }

      r.lifted = null;
      r.clear();
      r.ptr = {};
      for (let k = 0; k <= i; k++) r.persist[k] = 'sorted';
      r.step(
        L('arr[j + 1] = key;'),
        `Drop ${key} into the gap at index ${j + 1}. The first ${i + 1} numbers are now sorted.`,
        [v('key', key), v('j', j)],
      );
    }
    r.frames.pop();
    r.sortedAll();
    r.printArray(L('System.out.println(Arrays.toString(arr));'), 'The sorted array is printed. Program finished.');
    return { code, steps: r.steps };
  },
};
