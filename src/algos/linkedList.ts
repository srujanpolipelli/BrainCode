import type { Algorithm } from '../core/types';
import { lineFinder } from '../core/lines';
import { v } from '../core/recorder';
import { ListRec, composeDs, dsMain } from '../core/recorderDs';

const CLASS_SRC = `class SinglyLinkedList {
    class Node {
        int val;
        Node next;

        Node(int val) {
            this.val = val;
        }
    }

    private Node head;

    void addFirst(int x) {
        Node node = new Node(x);
        node.next = head;
        head = node;
    }

    void addLast(int x) {
        Node node = new Node(x);
        if (head == null) {
            head = node;
            return;
        }
        Node cur = head;
        while (cur.next != null) {
            cur = cur.next;
        }
        cur.next = node;
    }

    void remove(int x) {
        if (head == null) {
            return;
        }
        if (head.val == x) {
            head = head.next;
            return;
        }
        Node cur = head;
        while (cur.next != null && cur.next.val != x) {
            cur = cur.next;
        }
        if (cur.next != null) {
            cur.next = cur.next.next;
        }
    }

    boolean contains(int x) {
        Node cur = head;
        while (cur != null) {
            if (cur.val == x) {
                return true;
            }
            cur = cur.next;
        }
        return false;
    }
}`;

export const linkedList: Algorithm = {
  id: 'linked-list',
  name: 'Linked List',
  category: 'Data Structures',
  summary: 'A chain of nodes. Each node stores a value and a reference to the next node.',
  ideas: [
    'A `Node` has a value (`val`) and a link (`next`) to the following node.',
    '`head` points at the first node. If `head` is null, the list is empty.',
    'The last node\'s `next` is null.',
    'To reach a node you must walk from `head`, following `next` links one by one.',
    'Adding or removing is just changing a few links. No shifting like an array.',
  ],
  facts: [
    ['addFirst', 'O(1)'],
    ['addLast', 'O(n)'],
    ['remove', 'O(n)'],
    ['contains', 'O(n)'],
  ],
  view: 'list',
  legend: [],
  input: {
    kind: 'ops',
    defaultText: 'addLast 10, addLast 20, addFirst 5, addLast 30, contains 20, remove 10',
    ops: [
      { name: 'addFirst', arg: true, hint: 'addFirst 5' },
      { name: 'addLast', arg: true, hint: 'addLast 25' },
      { name: 'remove', arg: true, hint: 'remove 20' },
      { name: 'contains', arg: true, hint: 'contains 20' },
    ],
  },
  build(input) {
    const ops = input.ops ?? [];
    const { header, mainLines, firstOpLine, endLine } = dsMain('SinglyLinkedList', 'list', ops, new Set(['contains']));
    const code = composeDs(header, mainLines, CLASS_SRC);
    const L = lineFinder(code);
    const r = new ListRec();
    const headVar = (): [string, string] => v('head', r.head === null ? 'null' : `node(${r.node(r.head).v})`);

    r.step(firstOpLine - 1, 'A new empty list is created. `head` is null, which means "no nodes yet".', [headVar()]);

    for (let k = 0; k < ops.length; k++) {
      const op = ops[k];
      const x = op.arg!;
      const mainLine = firstOpLine + k;
      const callName = `${op.name}(${x})`;
      r.endMethod();

      if (op.name === 'addFirst') {
        r.step(mainLine, `Main calls \`addFirst(${x})\`. The new value goes at the very front.`, [v('x', x), headVar()]);
        r.frames.push(callName);
        const id = r.create(x, 0);
        r.ptr.node = id;
        r.step(L('Node node = new Node(x);', 0), `Create a new node holding ${x}. It is not connected to the list yet.`, [v('x', x), headVar()]);
        r.node(id).next = r.head;
        r.step(
          L('node.next = head;'),
          r.head === null
            ? 'Point the new node\'s `next` at the current `head`. The list is empty, so that is null.'
            : `Point the new node's \`next\` at the current first node (${r.node(r.head).v}). Now the new node links to the whole old list.`,
          [headVar()],
        );
        r.head = id;
        r.step(L('head = node;', 0), `Move \`head\` to the new node. It is now the first node of the list.`, [headVar()]);
        r.frames.pop();
      } else if (op.name === 'addLast') {
        r.step(mainLine, `Main calls \`addLast(${x})\`. The new value goes at the end.`, [v('x', x), headVar()]);
        r.frames.push(callName);
        const id = r.create(x, r.chain().length);
        r.ptr.node = id;
        r.step(L('Node node = new Node(x);', 1), `Create a new node holding ${x}. It is not connected to the list yet.`, [v('x', x), headVar()]);
        const empty = r.head === null;
        r.step(
          L('if (head == null) {', 0),
          empty ? 'Is the list empty? `head` is null. Yes!' : 'Is the list empty? `head` points to a node. No.',
          [headVar()],
        );
        if (empty) {
          r.head = id;
          r.step(L('head = node;', 1), 'The list was empty, so the new node becomes the first node.', [headVar()]);
          r.step(L('return;', 0), 'Nothing more to do. Return.', [headVar()]);
          r.frames.pop();
          continue;
        }
        r.ptr.cur = r.head;
        r.step(L('Node cur = head;', 0), '`cur` starts at the first node. We will walk to the last one.', [headVar()]);
        for (;;) {
          const curNode = r.node(r.ptr.cur!);
          const more = curNode.next !== null;
          r.step(
            L('while (cur.next != null) {'),
            more
              ? `Does \`cur\` (${curNode.v}) have a next node? Yes, so keep walking.`
              : `Does \`cur\` (${curNode.v}) have a next node? No, \`cur.next\` is null. We are at the last node.`,
            [v('cur', curNode.v)],
          );
          if (!more) break;
          r.ptr.cur = curNode.next;
          r.step(L('cur = cur.next;', 0), `Move \`cur\` forward to the next node (${r.node(curNode.next!).v}).`, [v('cur', r.node(curNode.next!).v)]);
        }
        r.node(r.ptr.cur!).next = id;
        r.step(L('cur.next = node;'), `Link the last node to the new node. ${x} is now the last node of the list.`, [headVar()]);
        r.frames.pop();
      } else if (op.name === 'remove') {
        r.step(mainLine, `Main calls \`remove(${x})\`. It deletes the first node that holds ${x}.`, [v('x', x), headVar()]);
        r.frames.push(callName);
        const empty = r.head === null;
        r.step(L('if (head == null) {', 1), empty ? 'Is the list empty? Yes.' : 'Is the list empty? No.', [headVar()]);
        if (empty) {
          r.step(L('return;', 1), 'Nothing to remove. Return.', [headVar()]);
          r.frames.pop();
          continue;
        }
        const headMatches = r.node(r.head!).v === x;
        r.step(
          L('if (head.val == x) {'),
          headMatches
            ? `Does the first node hold ${x}? Yes, so we just move \`head\` forward.`
            : `Does the first node (${r.node(r.head!).v}) hold ${x}? No, we have to search further.`,
          [headVar(), v('x', x)],
        );
        if (headMatches) {
          const old = r.head!;
          r.head = r.node(old).next;
          r.node(old).removed = true;
          r.node(old).slot = 0;
          r.step(
            L('head = head.next;'),
            'Move `head` to the second node. The old first node has no one pointing at it any more, so Java will clean it up (garbage collection).',
            [headVar()],
          );
          r.step(L('return;', 2), 'Done. Return.', [headVar()]);
          r.frames.pop();
          continue;
        }
        r.ptr.cur = r.head;
        r.step(L('Node cur = head;', 1), '`cur` starts at the first node. We look one step ahead (`cur.next`) so we can unlink it.', [headVar()]);
        for (;;) {
          const curNode = r.node(r.ptr.cur!);
          const nxt = curNode.next !== null ? r.node(curNode.next) : null;
          const keepGoing = nxt !== null && nxt.v !== x;
          r.step(
            L('while (cur.next != null && cur.next.val != x) {'),
            nxt === null
              ? 'There is no next node, so the value was not found. Stop.'
              : keepGoing
                ? `The next node holds ${nxt.v}, not ${x}. Keep walking.`
                : `The next node holds ${x}. Stop here, \`cur\` is the node just before it.`,
            [v('cur', curNode.v), v('x', x)],
          );
          if (!keepGoing) break;
          r.ptr.cur = curNode.next;
          r.step(L('cur = cur.next;', 1), `Move \`cur\` forward to ${r.node(curNode.next!).v}.`, [v('cur', r.node(curNode.next!).v)]);
        }
        const cur = r.node(r.ptr.cur!);
        const found = cur.next !== null;
        r.step(
          L('if (cur.next != null) {'),
          found ? `\`cur.next\` exists and holds ${x}, so we can remove it.` : `We reached the end and ${x} is not in the list. Nothing is removed.`,
          [v('x', x)],
        );
        if (found) {
          const victim = r.node(cur.next!);
          const idx = r.chain().indexOf(victim.id);
          cur.next = victim.next;
          victim.removed = true;
          victim.slot = idx < 0 ? 0 : idx;
          r.step(
            L('cur.next = cur.next.next;'),
            `Skip over the node holding ${x}: \`cur.next\` now points to the node after it. Nobody points at the removed node, so Java will clean it up.`,
            [headVar()],
          );
        }
        r.frames.pop();
      } else {
        r.step(mainLine, `Main calls \`contains(${x})\` and will print the answer.`, [v('x', x), headVar()]);
        r.frames.push(callName);
        r.ptr.cur = r.head;
        r.step(L('Node cur = head;', 2), '`cur` starts at the first node (or null for an empty list).', [headVar()]);
        let result = false;
        for (;;) {
          const curId = r.ptr.cur;
          const go = curId !== null && curId !== undefined;
          r.step(
            L('while (cur != null) {'),
            go ? `\`cur\` is not null, so there is a node to check.` : '`cur` is null. We fell off the end of the list.',
            [v('cur', go ? r.node(curId!).v : 'null')],
          );
          if (!go) break;
          const node = r.node(curId!);
          const hit = node.v === x;
          r.step(L('if (cur.val == x) {'), `Does this node hold ${x}? It holds ${node.v}. ${hit ? 'Yes!' : 'No.'}`, [v('cur', node.v), v('x', x)]);
          if (hit) {
            r.found = node.id;
            r.step(L('return true;'), `Found ${x}. Return true.`, [v('cur', node.v)]);
            result = true;
            break;
          }
          r.ptr.cur = node.next;
          r.step(L('cur = cur.next;', 2), node.next === null ? 'Move `cur` forward. It becomes null.' : `Move \`cur\` forward to ${r.node(node.next).v}.`, [
            v('cur', node.next === null ? 'null' : r.node(node.next).v),
          ]);
        }
        if (!result) r.step(L('return false;'), `We checked every node and never saw ${x}. Return false.`, [v('x', x)]);
        r.frames.pop();
        r.out.push(String(result));
        r.step(mainLine, `\`contains(${x})\` returned ${result}, and \`println\` prints it.`, [headVar()]);
      }
    }
    r.endMethod();
    r.frames = [];
    r.step(endLine, 'All operations are done. Program finished.', [headVar()]);
    return { code, steps: r.steps };
  },
};
