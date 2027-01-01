import type { Algorithm } from '../core/types';
import { lineFinder } from '../core/lines';
import { v } from '../core/recorder';
import { StackRec, composeDs, dsMain } from '../core/recorderDs';

const CAP = 8;

const CLASS_SRC = `class ArrayStack {
    private int[] data = new int[${CAP}];
    private int top = -1;

    void push(int x) {
        if (top == data.length - 1) {
            throw new RuntimeException("Stack overflow");
        }
        data[++top] = x;
    }

    int pop() {
        if (top == -1) {
            throw new RuntimeException("Stack underflow");
        }
        return data[top--];
    }

    int peek() {
        if (top == -1) {
            throw new RuntimeException("Stack is empty");
        }
        return data[top];
    }
}`;

export const stack: Algorithm = {
  id: 'stack',
  name: 'Stack',
  category: 'Data Structures',
  summary: 'Last In, First Out (LIFO). Like a pile of plates: you add and remove only at the top.',
  ideas: [
    'push(x) puts a value on top.',
    'pop() removes and returns the top value.',
    'peek() looks at the top value without removing it.',
    'A variable called `top` always points at the current top slot (-1 means empty).',
    'Pushing onto a full stack is an "overflow". Popping an empty one is an "underflow".',
  ],
  facts: [
    ['push', 'O(1)'],
    ['pop', 'O(1)'],
    ['peek', 'O(1)'],
    ['Order', 'LIFO'],
  ],
  view: 'stack',
  legend: [],
  input: {
    kind: 'ops',
    defaultText: 'push 10, push 20, push 30, pop, peek, push 40, pop',
    ops: [
      { name: 'push', arg: true, hint: 'push 25' },
      { name: 'pop', arg: false, hint: 'pop' },
      { name: 'peek', arg: false, hint: 'peek' },
    ],
  },
  build(input) {
    const ops = input.ops ?? [];
    const { header, mainLines, firstOpLine, endLine } = dsMain('ArrayStack', 's', ops, new Set(['pop', 'peek']));
    const code = composeDs(header, mainLines, CLASS_SRC);
    const L = lineFinder(code);
    const r = new StackRec(CAP);

    r.step(
      firstOpLine - 1,
      `A new empty stack is created. Inside it, an int array of size ${CAP} stores the values and \`top = -1\` means "empty".`,
      [v('top', -1)],
    );

    for (let k = 0; k < ops.length; k++) {
      const op = ops[k];
      const mainLine = firstOpLine + k;
      r.flash = null;
      const callName = `${op.name}(${op.arg ?? ''})`;
      let crashed = false;

      if (op.name === 'push') {
        const x = op.arg!;
        r.step(mainLine, `Main calls \`push(${x})\`.`, [v('top', r.top)]);
        r.frames.push(callName);
        const full = r.top === CAP - 1;
        r.step(
          L('if (top == data.length - 1) {'),
          full
            ? `Is the stack full? \`top\` (${r.top}) equals ${CAP - 1}, the last slot. Yes!`
            : `Is the stack full? \`top\` is ${r.top} and the last slot is ${CAP - 1}. No, there is room.`,
          [v('top', r.top), v('x', x)],
        );
        if (full) {
          r.flash = { index: r.top, type: 'error' };
          r.step(
            L('throw new RuntimeException("Stack overflow");'),
            'Stack overflow! There is no room, so Java throws an exception and the program stops here.',
            [v('top', r.top)],
            true,
          );
          crashed = true;
        } else {
          r.top++;
          r.data[r.top] = x;
          r.flash = { index: r.top, type: 'push' };
          r.step(
            L('data[++top] = x;'),
            `\`++top\` first moves \`top\` up to ${r.top}, then ${x} is stored in \`data[${r.top}]\`.`,
            [v('top', r.top), v('x', x)],
          );
        }
      } else if (op.name === 'pop') {
        r.step(mainLine, 'Main calls `pop()` and will print what it returns.', [v('top', r.top)]);
        r.frames.push(callName);
        const empty = r.top === -1;
        r.step(
          L('if (top == -1) {', 0),
          empty ? 'Is the stack empty? `top` is -1. Yes, nothing to remove.' : `Is the stack empty? \`top\` is ${r.top}, not -1. No.`,
          [v('top', r.top)],
        );
        if (empty) {
          r.flash = { index: 0, type: 'error' };
          r.step(
            L('throw new RuntimeException("Stack underflow");'),
            'Stack underflow! You cannot pop from an empty stack. Java throws an exception and the program stops.',
            [v('top', r.top)],
            true,
          );
          crashed = true;
        } else {
          const val = r.data[r.top]!;
          const was = r.top;
          r.top--;
          r.flash = { index: was, type: 'pop' };
          r.step(
            L('return data[top--];'),
            `Return \`data[${was}]\` (${val}), then \`top--\` moves \`top\` down to ${r.top}. The old value stays in memory (shown faded) but is now ignored.`,
            [v('top', r.top)],
          );
          r.frames.pop();
          r.out.push(String(val));
          r.flash = null;
          r.step(mainLine, `\`pop()\` gave back ${val}, and \`println\` prints it.`, [v('top', r.top)]);
        }
      } else {
        r.step(mainLine, 'Main calls `peek()` and will print what it returns.', [v('top', r.top)]);
        r.frames.push(callName);
        const empty = r.top === -1;
        r.step(
          L('if (top == -1) {', 1),
          empty ? 'Is the stack empty? Yes (`top` is -1).' : `Is the stack empty? \`top\` is ${r.top}. No.`,
          [v('top', r.top)],
        );
        if (empty) {
          r.flash = { index: 0, type: 'error' };
          r.step(
            L('throw new RuntimeException("Stack is empty");'),
            'The stack is empty, so there is nothing to peek at. Java throws an exception and the program stops.',
            [v('top', r.top)],
            true,
          );
          crashed = true;
        } else {
          const val = r.data[r.top]!;
          r.flash = { index: r.top, type: 'peek' };
          r.step(L('return data[top];'), `Return \`data[${r.top}]\` (${val}) without changing \`top\`. The stack stays the same.`, [
            v('top', r.top),
          ]);
          r.frames.pop();
          r.out.push(String(val));
          r.flash = null;
          r.step(mainLine, `\`peek()\` gave back ${val}, and \`println\` prints it.`, [v('top', r.top)]);
        }
      }
      if (crashed) {
        r.out.push('Exception in thread "main" java.lang.RuntimeException');
        return { code, steps: r.steps };
      }
      if (op.name === 'push') r.frames.pop(); // pop/peek already left the method before printing
      r.flash = null;
    }
    r.frames = [];
    r.step(endLine, 'All operations are done. Program finished.', [v('top', r.top)]);
    return { code, steps: r.steps };
  },
};
