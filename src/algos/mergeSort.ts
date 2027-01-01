import type { Algorithm } from '../core/types';
import { arrayLiteral, arrayProgram, lineFinder } from '../core/lines';
import { ArrayRec, v } from '../core/recorder';

const METHODS = `static void mergeSort(int[] arr, int left, int right) {
    if (left >= right) return;
    int mid = (left + right) / 2;
    mergeSort(arr, left, mid);
    mergeSort(arr, mid + 1, right);
    merge(arr, left, mid, right);
}

static void merge(int[] arr, int left, int mid, int right) {
    int[] temp = new int[right - left + 1];
    int i = left, j = mid + 1, k = 0;
    while (i <= mid && j <= right) {
        if (arr[i] <= arr[j]) temp[k++] = arr[i++];
        else temp[k++] = arr[j++];
    }
    while (i <= mid) temp[k++] = arr[i++];
    while (j <= right) temp[k++] = arr[j++];
    for (k = 0; k < temp.length; k++) {
        arr[left + k] = temp[k];
    }
}`;

export const mergeSort: Algorithm = {
  id: 'merge-sort',
  name: 'Merge Sort',
  category: 'Sorting',
  summary: 'Split the array in half again and again, then merge the sorted halves back together.',
  ideas: [
    'Divide: split the array into two halves until each piece has 1 number.',
    'A piece with 1 number is already sorted.',
    'Merge: combine two sorted pieces by always taking the smaller front number.',
    'Watch the call stack: this is recursion (a method calling itself).',
  ],
  facts: [
    ['Best case', 'O(n log n)'],
    ['Worst case', 'O(n log n)'],
    ['Extra memory', 'O(n)'],
    ['Stable?', 'Yes'],
  ],
  view: 'array',
  legend: ['range', 'compare', 'active', 'sorted'],
  input: { kind: 'array', defaultText: '38, 27, 43, 3, 9, 82, 10' },
  build(input) {
    const values = input.values;
    const n = values.length;
    const code = arrayProgram(
      'MergeSort',
      [arrayLiteral(values), 'mergeSort(arr, 0, arr.length - 1);', 'System.out.println(Arrays.toString(arr));'],
      METHODS,
    );
    const L = lineFinder(code);
    const r = new ArrayRec(values);

    const merge = (left: number, mid: number, right: number) => {
      r.frames.push(`merge(arr, ${left}, ${mid}, ${right})`);
      r.range = [left, right];
      const size = right - left + 1;
      const temp: (number | null)[] = Array(size).fill(null);
      r.aux = { title: 'temp[]', cells: temp, hl: null };
      r.clear();
      r.step(
        L('int[] temp = new int[right - left + 1];'),
        `Make a helper array \`temp\` with room for ${size} numbers. We will merge into it first.`,
        [v('left', left), v('mid', mid), v('right', right)],
      );
      let i = left;
      let j = mid + 1;
      let k = 0;
      const pointers = () => {
        r.point('i', i <= mid ? i : null);
        r.point('j', j <= right ? j : null);
      };
      pointers();
      r.step(
        L('int i = left, j = mid + 1, k = 0;'),
        `\`i\` is the front of the left half (index ${i}). \`j\` is the front of the right half (index ${j}). \`k\` is the next free slot in \`temp\`.`,
        [v('i', i), v('j', j), v('k', k)],
      );

      while (i <= mid && j <= right) {
        r.clear();
        r.aux!.hl = null;
        r.step(L('while (i <= mid && j <= right)'), 'Both halves still have numbers, so compare their front numbers.', [
          v('i', i),
          v('j', j),
          v('k', k),
        ]);
        const a = r.a(i);
        const b = r.a(j);
        const takeLeft = a <= b;
        r.mark(i, 'compare');
        r.mark(j, 'compare');
        r.step(
          L('if (arr[i] <= arr[j]) temp[k++] = arr[i++];'),
          `Compare \`arr[${i}]\` (${a}) with \`arr[${j}]\` (${b}). ${takeLeft ? `${a} is smaller or equal, so take it from the left half.` : `${b} is smaller, so take it from the right half.`}`,
          [v('i', i), v('j', j), v('k', k)],
        );
        if (takeLeft) {
          temp[k] = a;
          r.aux!.hl = k;
          r.clear();
          r.mark(i, 'active');
          i++;
          k++;
          pointers();
          r.step(L('if (arr[i] <= arr[j]) temp[k++] = arr[i++];'), `Copy ${a} into \`temp\`, then move \`i\` and \`k\` forward.`, [
            v('i', i),
            v('j', j),
            v('k', k),
          ]);
        } else {
          temp[k] = b;
          r.aux!.hl = k;
          r.clear();
          r.mark(j, 'active');
          j++;
          k++;
          pointers();
          r.step(L('else temp[k++] = arr[j++];'), `Copy ${b} into \`temp\`, then move \`j\` and \`k\` forward.`, [
            v('i', i),
            v('j', j),
            v('k', k),
          ]);
        }
      }

      r.clear();
      r.aux!.hl = null;
      r.step(
        L('while (i <= mid && j <= right)'),
        'One half is empty, so the comparing stops. Whatever is left in the other half is already sorted.',
        [v('i', i), v('j', j), v('k', k)],
      );
      while (i <= mid) {
        const a = r.a(i);
        temp[k] = a;
        r.aux!.hl = k;
        r.clear();
        r.mark(i, 'active');
        i++;
        k++;
        pointers();
        r.step(L('while (i <= mid) temp[k++] = arr[i++];'), `Copy the leftover ${a} from the left half into \`temp\`.`, [
          v('i', i),
          v('k', k),
        ]);
      }
      while (j <= right) {
        const b = r.a(j);
        temp[k] = b;
        r.aux!.hl = k;
        r.clear();
        r.mark(j, 'active');
        j++;
        k++;
        pointers();
        r.step(L('while (j <= right) temp[k++] = arr[j++];'), `Copy the leftover ${b} from the right half into \`temp\`.`, [
          v('j', j),
          v('k', k),
        ]);
      }

      r.ptr = {};
      r.clear();
      r.aux!.hl = null;
      r.step(
        L('for (k = 0; k < temp.length; k++) {'),
        'Now copy the merged, sorted numbers from `temp` back into the real array.',
        [v('k', 0)],
      );
      for (let t = 0; t < size; t++) {
        r.items[left + t].v = temp[t]!;
        r.clear();
        r.mark(left + t, 'active');
        r.aux!.hl = t;
        r.step(L('arr[left + k] = temp[k];'), `Write ${temp[t]} into \`arr[${left + t}]\`.`, [v('k', t), v('left', left)]);
      }
      r.aux = undefined;
      r.clear();
      r.frames.pop();
    };

    const sort = (left: number, right: number) => {
      r.frames.push(`mergeSort(arr, ${left}, ${right})`);
      const S = (line: number, note: string, vars: [string, string][] = []) => {
        r.range = [left, right];
        r.step(line, note, vars);
      };
      r.clear();
      r.ptr = {};
      if (left >= right) {
        S(
          L('if (left >= right) return;'),
          `This piece has ${left === right ? 'only 1 number' : 'no numbers'}, so it is already sorted. Return right away.`,
          [v('left', left), v('right', right)],
        );
        r.frames.pop();
        return;
      }
      S(L('if (left >= right) return;'), `The piece from index ${left} to ${right} has more than 1 number, so keep splitting.`, [
        v('left', left),
        v('right', right),
      ]);
      const mid = Math.floor((left + right) / 2);
      S(L('int mid = (left + right) / 2;'), `Split in the middle: \`mid = (${left} + ${right}) / 2 = ${mid}\`.`, [
        v('left', left),
        v('right', right),
        v('mid', mid),
      ]);
      S(L('mergeSort(arr, left, mid);'), `Sort the left half first (index ${left} to ${mid}).`, [v('mid', mid)]);
      sort(left, mid);
      S(L('mergeSort(arr, mid + 1, right);'), `Left half is done. Now sort the right half (index ${mid + 1} to ${right}).`, [v('mid', mid)]);
      sort(mid + 1, right);
      S(L('merge(arr, left, mid, right);'), `Both halves are sorted. Merge them into one sorted piece.`, [
        v('left', left),
        v('mid', mid),
        v('right', right),
      ]);
      merge(left, mid, right);
      r.frames.pop();
    };

    r.step(L('int[] arr ='), `An unsorted array of ${n} numbers is created.`);
    r.step(L('mergeSort(arr, 0, arr.length - 1);'), 'Call `mergeSort` on the whole array (index 0 to the last index).');
    sort(0, n - 1);
    r.sortedAll();
    r.printArray(L('System.out.println(Arrays.toString(arr));'), 'Everything is merged. The sorted array is printed. Program finished.');
    return { code, steps: r.steps };
  },
};
