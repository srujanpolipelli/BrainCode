import type { Algorithm } from '../core/types';
import { arrayLiteral, arrayProgram, lineFinder } from '../core/lines';
import { ArrayRec, v } from '../core/recorder';

const METHODS = `static int linearSearch(int[] arr, int target) {
    for (int i = 0; i < arr.length; i++) {
        if (arr[i] == target) {
            return i;
        }
    }
    return -1;
}`;

export const linearSearch: Algorithm = {
  id: 'linear-search',
  name: 'Linear Search',
  category: 'Searching',
  summary: 'Check every element from left to right until the target is found.',
  ideas: [
    'Look at one element at a time, starting from index 0.',
    'If it equals the target, return its index. Otherwise move on.',
    'If you reach the end, the target is not in the array (return -1).',
  ],
  facts: [
    ['Best case', 'O(1)'],
    ['Worst case', 'O(n)'],
    ['Extra memory', 'O(1)'],
    ['Needs sorted?', 'No'],
  ],
  view: 'array',
  legend: ['active', 'compare', 'found'],
  input: { kind: 'search', defaultText: '7, 3, 9, 1, 5, 8', defaultTarget: 5 },
  build(input) {
    const values = input.values;
    const target = input.target ?? 0;
    const code = arrayProgram(
      'LinearSearch',
      [
        arrayLiteral(values),
        `int target = ${target};`,
        'int index = linearSearch(arr, target);',
        'System.out.println(index);',
      ],
      METHODS,
    );
    const L = lineFinder(code);
    const r = new ArrayRec(values);

    r.step(L('int[] arr ='), `An array of ${values.length} numbers is created. We want to find ${target} in it.`);
    r.step(L('int target ='), `The number we search for is stored in \`target\` (${target}).`, [v('target', target)]);
    r.step(
      L('int index = linearSearch'),
      'Call `linearSearch`. It will check the numbers one by one, starting from the left.',
      [v('target', target)],
    );
    r.frames.push('linearSearch(arr, target)');

    let foundAt = -1;
    for (let i = 0; i < values.length; i++) {
      r.clear();
      r.point('i', i);
      r.mark(i, 'active');
      r.step(
        L('for (int i = 0'),
        i === 0 ? 'Start at the first position: `i = 0`.' : `Move to the next position: \`i = ${i}\`.`,
        [v('i', i), v('target', target)],
      );
      r.mark(i, 'compare');
      const eq = r.a(i) === target;
      r.step(
        L('if (arr[i] == target)'),
        `Is \`arr[${i}]\` (${r.a(i)}) equal to ${target}? ${eq ? 'Yes!' : 'No, so keep looking.'}`,
        [v('i', i), v('arr[i]', r.a(i)), v('target', target)],
      );
      if (eq) {
        r.mark(i, 'found');
        r.step(L('return i;'), `Found it. ${target} is at index ${i}, so the method returns ${i}.`, [v('i', i)]);
        foundAt = i;
        break;
      }
    }
    if (foundAt < 0) {
      r.clear();
      r.ptr = {};
      r.step(
        L('return -1;'),
        `We reached the end and never saw ${target}. Java code often uses -1 to mean "not found".`,
        [v('target', target)],
      );
    }
    r.frames.pop();
    r.out.push(String(foundAt));
    r.step(
      L('System.out.println(index);'),
      foundAt >= 0
        ? `The returned index (${foundAt}) is printed. Program finished.`
        : 'The returned value -1 is printed, meaning "not found". Program finished.',
      [v('index', foundAt)],
    );
    return { code, steps: r.steps };
  },
};
