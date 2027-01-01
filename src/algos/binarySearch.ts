import type { Algorithm } from '../core/types';
import { arrayLiteral, arrayProgram, lineFinder } from '../core/lines';
import { ArrayRec, v } from '../core/recorder';

const METHODS = `static int binarySearch(int[] arr, int target) {
    int low = 0, high = arr.length - 1;
    while (low <= high) {
        int mid = (low + high) / 2;
        if (arr[mid] == target) {
            return mid;
        } else if (arr[mid] < target) {
            low = mid + 1;
        } else {
            high = mid - 1;
        }
    }
    return -1;
}`;

export const binarySearch: Algorithm = {
  id: 'binary-search',
  name: 'Binary Search',
  category: 'Searching',
  summary: 'Repeatedly halve a sorted array by looking at the middle element.',
  ideas: [
    'The array must already be sorted.',
    'Look at the middle. If it is the target, done.',
    'If the middle is too small, the target can only be on the right. If too big, only on the left.',
    'Each step throws away half of the remaining numbers.',
  ],
  facts: [
    ['Best case', 'O(1)'],
    ['Worst case', 'O(log n)'],
    ['Extra memory', 'O(1)'],
    ['Needs sorted?', 'Yes'],
  ],
  view: 'array',
  legend: ['compare', 'found', 'dim'],
  input: { kind: 'search', defaultText: '4, 9, 13, 21, 28, 35, 42, 57', defaultTarget: 35 },
  build(input) {
    const original = input.values;
    const values = [...original].sort((a, b) => a - b);
    const changed = values.some((x, i) => x !== original[i]);
    const target = input.target ?? 0;
    const n = values.length;
    const code = arrayProgram(
      'BinarySearch',
      [
        arrayLiteral(values),
        `int target = ${target};`,
        'int index = binarySearch(arr, target);',
        'System.out.println(index);',
      ],
      METHODS,
    );
    const L = lineFinder(code);
    const r = new ArrayRec(values);

    const setDim = (low: number, high: number) => {
      r.persist = {};
      for (let i = 0; i < n; i++) if (i < low || i > high) r.persist[i] = 'dim';
    };

    r.step(
      L('int[] arr ='),
      'A sorted array is created. Binary search only works because the numbers are in order.',
    );
    r.step(L('int target ='), `We want to find ${target}.`, [v('target', target)]);
    r.step(L('int index = binarySearch'), 'Call `binarySearch`. It will keep cutting the search area in half.', [
      v('target', target),
    ]);
    r.frames.push('binarySearch(arr, target)');

    let low = 0;
    let high = n - 1;
    r.point('low', low);
    r.point('high', high);
    r.step(
      L('int low = 0, high'),
      `Start by considering the whole array: \`low = 0\` is the left end and \`high = ${high}\` is the right end.`,
      [v('low', low), v('high', high)],
    );

    let foundAt = -1;
    for (;;) {
      r.clear();
      r.point('mid', null);
      const go = low <= high;
      r.step(
        L('while (low <= high)'),
        go
          ? `\`low\` (${low}) <= \`high\` (${high}), so there is still something to search.`
          : `\`low\` (${low}) is now greater than \`high\` (${high}). Nothing is left to search, so ${target} is not in the array.`,
        [v('low', low), v('high', high)],
      );
      if (!go) break;

      const mid = Math.floor((low + high) / 2);
      r.point('mid', mid);
      r.mark(mid, 'compare');
      r.step(L('int mid ='), `Look at the middle: \`mid = (${low} + ${high}) / 2 = ${mid}\`.`, [
        v('low', low),
        v('high', high),
        v('mid', mid),
      ]);

      const val = r.a(mid);
      const vars: [string, string][] = [v('low', low), v('high', high), v('mid', mid), v('arr[mid]', val)];
      const eq = val === target;
      r.step(
        L('if (arr[mid] == target)'),
        `Is \`arr[${mid}]\` (${val}) equal to ${target}? ${eq ? 'Yes!' : 'No.'}`,
        vars,
      );
      if (eq) {
        r.mark(mid, 'found');
        r.step(L('return mid;'), `Found ${target} at index ${mid}. Return ${mid}.`, vars);
        foundAt = mid;
        break;
      }

      const less = val < target;
      r.step(
        L('else if (arr[mid] < target)'),
        less
          ? `Is ${val} < ${target}? Yes. The target is bigger, so it can only be on the right side.`
          : `Is ${val} < ${target}? No. So ${val} is bigger than ${target}, and the target can only be on the left side.`,
        vars,
      );
      if (less) {
        low = mid + 1;
        setDim(low, high);
        r.point('low', low);
        r.step(
          L('low = mid + 1;'),
          `Throw away everything up to and including index ${mid}. Move \`low\` to ${low}.`,
          [v('low', low), v('high', high), v('mid', mid)],
        );
      } else {
        r.step(L('} else {'), 'The element is not smaller, so we take the "else" branch.', vars);
        high = mid - 1;
        setDim(low, high);
        r.point('high', high);
        r.step(
          L('high = mid - 1;'),
          `Throw away everything from index ${mid} onward. Move \`high\` to ${high}.`,
          [v('low', low), v('high', high), v('mid', mid)],
        );
      }
    }

    if (foundAt < 0) {
      r.step(L('return -1;'), 'Return -1 to say "not found".', [v('target', target)]);
    }
    r.frames.pop();
    r.out.push(String(foundAt));
    r.step(
      L('System.out.println(index);'),
      foundAt >= 0 ? `Prints ${foundAt}, the index where ${target} lives. Program finished.` : 'Prints -1 (not found). Program finished.',
      [v('index', foundAt)],
    );
    return {
      code,
      steps: r.steps,
      notice: changed ? 'Binary search needs sorted numbers, so BrainCode sorted your input first.' : undefined,
    };
  },
};
