import type { Algorithm } from '../core/types';
import { lineFinder } from '../core/lines';
import { v } from '../core/recorder';
import { QueueRec, composeDs, dsMain } from '../core/recorderDs';

const CAP = 6;

const CLASS_SRC = `class ArrayQueue {
    private int[] data = new int[${CAP}];
    private int front = 0, rear = -1, size = 0;

    void enqueue(int x) {
        if (size == data.length) {
            throw new RuntimeException("Queue is full");
        }
        rear = (rear + 1) % data.length;
        data[rear] = x;
        size++;
    }

    int dequeue() {
        if (size == 0) {
            throw new RuntimeException("Queue is empty");
        }
        int x = data[front];
        front = (front + 1) % data.length;
        size--;
        return x;
    }

    int peek() {
        if (size == 0) {
            throw new RuntimeException("Queue is empty");
        }
        return data[front];
    }
}`;

export const queue: Algorithm = {
  id: 'queue',
  name: 'Queue',
  category: 'Data Structures',
  summary: 'First In, First Out (FIFO). Like a line at a ticket counter: join at the back, leave from the front.',
  ideas: [
    'enqueue(x) adds a value at the back (`rear`).',
    'dequeue() removes and returns the value at the front.',
    'This version is a circular array: when `rear` reaches the end it wraps around to index 0 using `%`.',
    '`size` counts how many values are really in the queue.',
  ],
  facts: [
    ['enqueue', 'O(1)'],
    ['dequeue', 'O(1)'],
    ['peek', 'O(1)'],
    ['Order', 'FIFO'],
  ],
  view: 'queue',
  legend: [],
  input: {
    kind: 'ops',
    defaultText: 'enqueue 5, enqueue 8, enqueue 2, dequeue, enqueue 9, peek, dequeue',
    ops: [
      { name: 'enqueue', arg: true, hint: 'enqueue 25' },
      { name: 'dequeue', arg: false, hint: 'dequeue' },
      { name: 'peek', arg: false, hint: 'peek' },
    ],
  },
  build(input) {
    const ops = input.ops ?? [];
    const { header, mainLines, firstOpLine, endLine } = dsMain('ArrayQueue', 'q', ops, new Set(['dequeue', 'peek']));
    const code = composeDs(header, mainLines, CLASS_SRC);
    const L = lineFinder(code);
    const r = new QueueRec(CAP);
    const vars = (): [string, string][] => [v('front', r.front), v('rear', r.rear), v('size', r.size)];

    r.step(
      firstOpLine - 1,
      `A new empty queue is created with room for ${CAP} values. \`front = 0\`, \`rear = -1\` (nothing added yet) and \`size = 0\`.`,
      vars(),
    );

    for (let k = 0; k < ops.length; k++) {
      const op = ops[k];
      const mainLine = firstOpLine + k;
      r.flash = null;
      const callName = `${op.name}(${op.arg ?? ''})`;

      if (op.name === 'enqueue') {
        const x = op.arg!;
        r.step(mainLine, `Main calls \`enqueue(${x})\`.`, vars());
        r.frames.push(callName);
        const full = r.size === CAP;
        r.step(
          L('if (size == data.length) {'),
          full
            ? `Is the queue full? \`size\` is ${r.size} and the array holds ${CAP}. Yes!`
            : `Is the queue full? \`size\` is ${r.size} and the array holds ${CAP}. No, there is space.`,
          vars(),
        );
        if (full) {
          r.flash = { index: r.rear, type: 'error' };
          r.step(L('throw new RuntimeException("Queue is full");'), 'Queue is full! Java throws an exception and the program stops.', vars(), true);
          r.out.push('Exception in thread "main" java.lang.RuntimeException');
          return { code, steps: r.steps };
        }
        const old = r.rear;
        r.rear = (r.rear + 1) % CAP;
        r.step(
          L('rear = (rear + 1) % data.length;'),
          r.rear === 0 && old === CAP - 1
            ? `\`rear\` was at the last slot (${old}). \`(${old} + 1) % ${CAP}\` is 0, so it wraps around to the start.`
            : `Move \`rear\` forward: \`(${old} + 1) % ${CAP}\` = ${r.rear}.`,
          vars(),
        );
        r.data[r.rear] = x;
        r.flash = { index: r.rear, type: 'push' };
        r.step(L('data[rear] = x;'), `Store ${x} in \`data[${r.rear}]\`.`, vars());
        r.size++;
        r.flash = null;
        r.step(L('size++;'), `One more value is in the queue, so \`size\` becomes ${r.size}.`, vars());
        r.frames.pop();
      } else if (op.name === 'dequeue') {
        r.step(mainLine, 'Main calls `dequeue()` and will print what it returns.', vars());
        r.frames.push(callName);
        const empty = r.size === 0;
        r.step(
          L('if (size == 0) {', 0),
          empty ? 'Is the queue empty? `size` is 0. Yes!' : `Is the queue empty? \`size\` is ${r.size}. No.`,
          vars(),
        );
        if (empty) {
          r.flash = { index: r.front, type: 'error' };
          r.step(L('throw new RuntimeException("Queue is empty");', 0), 'Queue is empty! Nothing to remove. Java throws an exception and the program stops.', vars(), true);
          r.out.push('Exception in thread "main" java.lang.RuntimeException');
          return { code, steps: r.steps };
        }
        const val = r.data[r.front]!;
        const was = r.front;
        r.flash = { index: was, type: 'pop' };
        r.step(L('int x = data[front];'), `Read the value at the front: \`data[${was}]\` = ${val}. Keep it in \`x\`.`, [...vars(), v('x', val)]);
        r.front = (r.front + 1) % CAP;
        r.flash = null;
        r.step(L('front = (front + 1) % data.length;'), `Move \`front\` forward to ${r.front} (wrapping around if needed).`, [...vars(), v('x', val)]);
        r.size--;
        r.step(L('size--;'), `One value left the queue, so \`size\` becomes ${r.size}. The old value stays in memory (shown faded) but is ignored.`, [
          ...vars(),
          v('x', val),
        ]);
        r.step(L('return x;'), `Return ${val}.`, [...vars(), v('x', val)]);
        r.frames.pop();
        r.out.push(String(val));
        r.step(mainLine, `\`dequeue()\` gave back ${val}, and \`println\` prints it.`, vars());
      } else {
        r.step(mainLine, 'Main calls `peek()` and will print what it returns.', vars());
        r.frames.push(callName);
        const empty = r.size === 0;
        r.step(
          L('if (size == 0) {', 1),
          empty ? 'Is the queue empty? Yes (`size` is 0).' : `Is the queue empty? \`size\` is ${r.size}. No.`,
          vars(),
        );
        if (empty) {
          r.flash = { index: r.front, type: 'error' };
          r.step(L('throw new RuntimeException("Queue is empty");', 1), 'Queue is empty, so there is nothing to peek at. The program stops.', vars(), true);
          r.out.push('Exception in thread "main" java.lang.RuntimeException');
          return { code, steps: r.steps };
        }
        const val = r.data[r.front]!;
        r.flash = { index: r.front, type: 'peek' };
        r.step(L('return data[front];'), `Return \`data[${r.front}]\` (${val}) without removing it. The queue stays the same.`, vars());
        r.frames.pop();
        r.out.push(String(val));
        r.flash = null;
        r.step(mainLine, `\`peek()\` gave back ${val}, and \`println\` prints it.`, vars());
      }
      r.flash = null;
    }
    r.frames = [];
    r.step(endLine, 'All operations are done. Program finished.', vars());
    return { code, steps: r.steps };
  },
};
