import type { Algorithm } from '../core/types';
import { arrayLiteral, arrayProgram, lineFinder } from '../core/lines';
import { ArrayRec, swapWithTemp, v } from '../core/recorder';

const METHODS = `static void bubbleSort(int[] arr) {
    int n = arr.length;
    for (int i = 0; i < n - 1; i++) {
        boolean swapped = false;
        for (int j = 0; j < n - i - 1; j++) {
            if (arr[j] > arr[j + 1]) {
                int temp = arr[j];
                arr[j] = arr[j + 1];
                arr[j + 1] = temp;
                swapped = true;
            }
        }
        if (!swapped) break;
    }
}`;

export const bubbleSort: Algorithm = {
  id: 'bubble-sort',
  name: 'Bubble Sort',
  category: 'Sorting',
  summary: 'Compare neighbours and swap them if they are in the wrong order. Big values "bubble" to the right.',
  ideas: [
    'Compare two neighbouring numbers.',
    'If the left one is bigger, swap them.',
    'After one full pass, the biggest number has reached the end.',
    'Repeat until a whole pass makes no swaps.',
  ],
  facts: [
    ['Best case', 'O(n)'],
    ['Worst case', 'O(n²)'],
    ['Extra memory', 'O(1)'],
    ['Stable?', 'Yes'],
  ],
  view: 'array',
  legend: ['compare', 'swap', 'sorted'],
  input: { kind: 'array', defaultText: '6, 3, 8, 2, 9, 1, 5' },
  build(input) {
    const values = input.values;
    const n = values.length;
    const code = arrayProgram(
      'BubbleSort',
      [arrayLiteral(values), 'bubbleSort(arr);', 'System.out.println(Arrays.toString(arr));'],
      METHODS,
    );
    const L = lineFinder(code);
    const r = new ArrayRec(values);

    r.step(L('int[] arr ='), `An unsorted array of ${n} numbers is created.`);
    r.step(L('bubbleSort(arr);'), 'Call `bubbleSort`. It sorts the array in place.');
    r.frames.push('bubbleSort(arr)');
    r.step(L('int n = arr.length;'), `\`n\` stores the array length: ${n}.`, [v('n', n)]);

    for (let i = 0; i < n - 1; i++) {
      r.clear();
      r.step(
        L('for (int i = 0'),
        `Pass ${i + 1} of at most ${n - 1}. We will push the ${i === 0 ? 'biggest' : 'next biggest'} number to the right.`,
        [v('i', i), v('n', n)],
      );
      let swapped = false;
      r.step(L('boolean swapped = false;'), 'Remember whether this pass swaps anything. If it does not, the array is already sorted.', [
        v('i', i),
        v('swapped', swapped),
      ]);

      for (let j = 0; j < n - i - 1; j++) {
        r.clear();
        r.point('j', j);
        r.mark(j, 'active');
        r.mark(j + 1, 'active');
        r.step(L('for (int j = 0'), `Look at the pair at positions ${j} and ${j + 1}.`, [
          v('i', i),
          v('j', j),
          v('swapped', swapped),
        ]);
        const left = r.a(j);
        const right = r.a(j + 1);
        const bigger = left > right;
        r.mark(j, 'compare');
        r.mark(j + 1, 'compare');
        r.step(
          L('if (arr[j] > arr[j + 1])'),
          `Is \`arr[${j}]\` (${left}) > \`arr[${j + 1}]\` (${right})? ${bigger ? 'Yes, they are in the wrong order, so swap them.' : 'No, they are already in order. Leave them.'}`,
          [v('j', j), v('arr[j]', left), v('arr[j+1]', right)],
        );
        if (bigger) {
          swapWithTemp(
            r,
            [L('int temp = arr[j];'), L('arr[j] = arr[j + 1];'), L('arr[j + 1] = temp;')],
            j,
            j + 1,
            'j',
            'j + 1',
            [v('j', j)],
          );
          swapped = true;
          r.step(L('swapped = true;'), 'Note that something moved in this pass.', [v('j', j), v('swapped', swapped)]);
        }
      }

      r.clear();
      r.ptr = {};
      r.persist[n - i - 1] = 'sorted';
      if (!swapped) {
        r.step(
          L('if (!swapped) break;'),
          'Nothing was swapped in this pass, so the whole array is sorted. Stop early.',
          [v('swapped', swapped)],
        );
        break;
      }
      r.step(
        L('if (!swapped) break;'),
        `Something was swapped, so we need another pass. The number at index ${n - i - 1} is now in its final place.`,
        [v('swapped', swapped)],
      );
    }
    r.frames.pop();
    r.sortedAll();
    r.printArray(L('System.out.println(Arrays.toString(arr));'), 'The sorted array is printed. Program finished.');
    return { code, steps: r.steps };
  },
};
