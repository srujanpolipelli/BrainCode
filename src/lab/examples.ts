export interface Example {
  id: string;
  name: string;
  code: string;
}

export const EXAMPLES: Example[] = [
  {
    id: 'bubble',
    name: 'Bubble sort (array + swap)',
    code: `import java.util.Arrays;

public class Main {
    public static void main(String[] args) {
        int[] arr = {5, 2, 9, 1, 7};
        bubbleSort(arr);
        System.out.println(Arrays.toString(arr));
    }

    static void bubbleSort(int[] arr) {
        int n = arr.length;
        for (int i = 0; i < n - 1; i++) {
            for (int j = 0; j < n - i - 1; j++) {
                if (arr[j] > arr[j + 1]) {
                    int temp = arr[j];
                    arr[j] = arr[j + 1];
                    arr[j + 1] = temp;
                }
            }
        }
    }
}
`,
  },
  {
    id: 'sum',
    name: 'Sum of an array (loop)',
    code: `public class Main {
    public static void main(String[] args) {
        int[] numbers = {4, 8, 15, 16, 23, 42};
        int sum = 0;
        for (int i = 0; i < numbers.length; i++) {
            sum = sum + numbers[i];
        }
        System.out.println("Sum = " + sum);
    }
}
`,
  },
  {
    id: 'binary',
    name: 'Binary search',
    code: `public class Main {
    public static void main(String[] args) {
        int[] arr = {3, 8, 12, 19, 25, 31, 40};
        int index = binarySearch(arr, 25);
        System.out.println("Found at index " + index);
    }

    static int binarySearch(int[] arr, int target) {
        int low = 0;
        int high = arr.length - 1;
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
    }
}
`,
  },
  {
    id: 'factorial',
    name: 'Factorial (recursion)',
    code: `public class Main {
    public static void main(String[] args) {
        int result = factorial(5);
        System.out.println("5! = " + result);
    }

    static int factorial(int n) {
        if (n <= 1) {
            return 1;
        }
        return n * factorial(n - 1);
    }
}
`,
  },
  {
    id: 'fibonacci',
    name: 'Fibonacci (recursion)',
    code: `public class Main {
    public static void main(String[] args) {
        System.out.println("fib(5) = " + fib(5));
    }

    static int fib(int n) {
        if (n < 2) {
            return n;
        }
        return fib(n - 1) + fib(n - 2);
    }
}
`,
  },
  {
    id: 'merge',
    name: 'Merge sort (recursion + helper array)',
    code: `import java.util.Arrays;

public class Main {
    public static void main(String[] args) {
        int[] arr = {6, 3, 8, 1, 5, 2};
        mergeSort(arr, 0, arr.length - 1);
        System.out.println(Arrays.toString(arr));
    }

    static void mergeSort(int[] arr, int left, int right) {
        if (left >= right) {
            return;
        }
        int mid = (left + right) / 2;
        mergeSort(arr, left, mid);
        mergeSort(arr, mid + 1, right);
        merge(arr, left, mid, right);
    }

    static void merge(int[] arr, int left, int mid, int right) {
        int[] temp = new int[right - left + 1];
        int i = left;
        int j = mid + 1;
        int k = 0;
        while (i <= mid && j <= right) {
            if (arr[i] <= arr[j]) {
                temp[k++] = arr[i++];
            } else {
                temp[k++] = arr[j++];
            }
        }
        while (i <= mid) {
            temp[k++] = arr[i++];
        }
        while (j <= right) {
            temp[k++] = arr[j++];
        }
        for (int t = 0; t < temp.length; t++) {
            arr[left + t] = temp[t];
        }
    }
}
`,
  },
  {
    id: 'reverse',
    name: 'Reverse an array (two pointers)',
    code: `import java.util.Arrays;

public class Main {
    public static void main(String[] args) {
        int[] arr = {1, 2, 3, 4, 5, 6};
        int left = 0;
        int right = arr.length - 1;
        while (left < right) {
            int temp = arr[left];
            arr[left] = arr[right];
            arr[right] = temp;
            left++;
            right--;
        }
        System.out.println(Arrays.toString(arr));
    }
}
`,
  },
  {
    id: 'primes',
    name: 'Prime numbers up to 30',
    code: `public class Main {
    public static void main(String[] args) {
        for (int n = 2; n <= 30; n++) {
            if (isPrime(n)) {
                System.out.print(n + " ");
            }
        }
        System.out.println();
    }

    static boolean isPrime(int n) {
        for (int d = 2; d * d <= n; d++) {
            if (n % d == 0) {
                return false;
            }
        }
        return true;
    }
}
`,
  },
  {
    id: 'vowels',
    name: 'Count vowels in a string',
    code: `public class Main {
    public static void main(String[] args) {
        String word = "programming";
        int count = 0;
        for (int i = 0; i < word.length(); i++) {
            char c = word.charAt(i);
            if (c == 'a' || c == 'e' || c == 'i' || c == 'o' || c == 'u') {
                count++;
            }
        }
        System.out.println(word + " has " + count + " vowels");
    }
}
`,
  },
  {
    id: 'selection',
    name: 'Selection sort',
    code: `import java.util.Arrays;

public class Main {
    public static void main(String[] args) {
        int[] arr = {29, 10, 14, 37, 13};
        for (int i = 0; i < arr.length - 1; i++) {
            int minIdx = i;
            for (int j = i + 1; j < arr.length; j++) {
                if (arr[j] < arr[minIdx]) {
                    minIdx = j;
                }
            }
            int temp = arr[minIdx];
            arr[minIdx] = arr[i];
            arr[i] = temp;
        }
        System.out.println(Arrays.toString(arr));
    }
}
`,
  },
  {
    id: 'linkedlist',
    name: 'Linked list (your own Node class)',
    code: `public class Main {
    static class Node {
        int data;
        Node next;

        Node(int data) {
            this.data = data;
        }
    }

    public static void main(String[] args) {
        Node head = null;
        head = addLast(head, 10);
        head = addLast(head, 20);
        head = addFirst(head, 5);
        head = addLast(head, 30);
        printList(head);
        head = reverse(head);
        printList(head);
    }

    static Node addFirst(Node head, int value) {
        Node node = new Node(value);
        node.next = head;
        return node;
    }

    static Node addLast(Node head, int value) {
        Node node = new Node(value);
        if (head == null) {
            return node;
        }
        Node cur = head;
        while (cur.next != null) {
            cur = cur.next;
        }
        cur.next = node;
        return head;
    }

    static Node reverse(Node head) {
        Node prev = null;
        Node cur = head;
        while (cur != null) {
            Node next = cur.next;
            cur.next = prev;
            prev = cur;
            cur = next;
        }
        return prev;
    }

    static void printList(Node head) {
        Node cur = head;
        while (cur != null) {
            System.out.print(cur.data + " -> ");
            cur = cur.next;
        }
        System.out.println("null");
    }
}
`,
  },
  {
    id: 'bst',
    name: 'Binary search tree (TreeNode)',
    code: `public class Main {
    static class TreeNode {
        int val;
        TreeNode left;
        TreeNode right;

        TreeNode(int val) {
            this.val = val;
        }
    }

    public static void main(String[] args) {
        TreeNode root = null;
        int[] values = {50, 30, 70, 20, 40, 60, 80};
        for (int v : values) {
            root = insert(root, v);
        }
        inorder(root);
        System.out.println();
        System.out.println("Height: " + height(root));
        System.out.println("Contains 60? " + contains(root, 60));
    }

    static TreeNode insert(TreeNode node, int val) {
        if (node == null) {
            return new TreeNode(val);
        }
        if (val < node.val) {
            node.left = insert(node.left, val);
        } else {
            node.right = insert(node.right, val);
        }
        return node;
    }

    static void inorder(TreeNode node) {
        if (node == null) {
            return;
        }
        inorder(node.left);
        System.out.print(node.val + " ");
        inorder(node.right);
    }

    static int height(TreeNode node) {
        if (node == null) {
            return 0;
        }
        return 1 + Math.max(height(node.left), height(node.right));
    }

    static boolean contains(TreeNode node, int target) {
        if (node == null) {
            return false;
        }
        if (target == node.val) {
            return true;
        }
        return target < node.val ? contains(node.left, target) : contains(node.right, target);
    }
}
`,
  },
  {
    id: 'stackclass',
    name: 'Stack class (array inside an object)',
    code: `public class Main {
    static class ArrayStack {
        private int[] data = new int[5];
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
            return data[top];
        }

        boolean isEmpty() {
            return top == -1;
        }
    }

    public static void main(String[] args) {
        ArrayStack s = new ArrayStack();
        s.push(10);
        s.push(20);
        s.push(30);
        System.out.println(s.pop());
        System.out.println(s.peek());
        s.push(40);
        while (!s.isEmpty()) {
            System.out.println("pop " + s.pop());
        }
        try {
            s.pop();
        } catch (RuntimeException e) {
            System.out.println("Caught: " + e.getMessage());
        }
    }
}
`,
  },
  {
    id: 'arraylist',
    name: 'ArrayList (add, remove, sort, loop)',
    code: `import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

public class Main {
    public static void main(String[] args) {
        List<Integer> nums = new ArrayList<>();
        nums.add(5);
        nums.add(3);
        nums.add(8);
        nums.add(1);
        System.out.println(nums);
        nums.remove(Integer.valueOf(3));
        nums.remove(0);
        int sum = 0;
        for (int n : nums) {
            sum += n;
        }
        System.out.println(nums + " sum=" + sum);
        nums.add(0, 99);
        Collections.sort(nums);
        System.out.println(nums + " first=" + nums.get(0));
    }
}
`,
  },
  {
    id: 'stackjava',
    name: 'Stack: balanced brackets',
    code: `import java.util.Stack;

public class Main {
    public static void main(String[] args) {
        System.out.println(isBalanced("{[()]}"));
        System.out.println(isBalanced("{[(])}"));
    }

    static boolean isBalanced(String text) {
        Stack<Character> stack = new Stack<>();
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if (c == '(' || c == '[' || c == '{') {
                stack.push(c);
            } else {
                if (stack.isEmpty()) {
                    return false;
                }
                char open = stack.pop();
                if ((c == ')' && open != '(') || (c == ']' && open != '[') || (c == '}' && open != '{')) {
                    return false;
                }
            }
        }
        return stack.isEmpty();
    }
}
`,
  },
  {
    id: 'queue',
    name: 'Queue: breadth-first search',
    code: `import java.util.LinkedList;
import java.util.Queue;

public class Main {
    public static void main(String[] args) {
        int[][] graph = {
            {0, 1, 1, 0, 0},
            {1, 0, 0, 1, 0},
            {1, 0, 0, 1, 1},
            {0, 1, 1, 0, 1},
            {0, 0, 1, 1, 0}
        };
        boolean[] visited = new boolean[5];
        Queue<Integer> queue = new LinkedList<>();
        queue.add(0);
        visited[0] = true;
        while (!queue.isEmpty()) {
            int node = queue.poll();
            System.out.print(node + " ");
            for (int next = 0; next < 5; next++) {
                if (graph[node][next] == 1 && !visited[next]) {
                    visited[next] = true;
                    queue.add(next);
                }
            }
        }
        System.out.println();
    }
}
`,
  },
  {
    id: 'hashmap',
    name: 'HashMap: counting words',
    code: `import java.util.HashMap;
import java.util.Map;

public class Main {
    public static void main(String[] args) {
        String text = "to be or not to be that is the question";
        Map<String, Integer> counts = new HashMap<>();
        for (String word : text.split(" ")) {
            counts.put(word, counts.getOrDefault(word, 0) + 1);
        }
        System.out.println(counts);
        for (Map.Entry<String, Integer> e : counts.entrySet()) {
            if (e.getValue() > 1) {
                System.out.println(e.getKey() + " appears " + e.getValue() + " times");
            }
        }
    }
}
`,
  },
  {
    id: 'heap',
    name: 'PriorityQueue (a heap)',
    code: `import java.util.PriorityQueue;

public class Main {
    public static void main(String[] args) {
        PriorityQueue<Integer> heap = new PriorityQueue<>();
        int[] values = {42, 17, 8, 23, 4, 15};
        for (int v : values) {
            heap.add(v);
        }
        System.out.println(heap);
        while (!heap.isEmpty()) {
            System.out.print(heap.poll() + " ");
        }
        System.out.println();
    }
}
`,
  },
  {
    id: 'inherit',
    name: 'Inheritance and polymorphism',
    code: `public class Main {
    interface Speaker {
        String speak();
    }

    static abstract class Animal implements Speaker {
        protected String name;

        Animal(String name) {
            this.name = name;
        }

        public String toString() {
            return name + " says " + speak();
        }
    }

    static class Dog extends Animal {
        Dog(String name) {
            super(name);
        }

        public String speak() {
            return "Woof";
        }
    }

    static class Cat extends Animal {
        Cat(String name) {
            super(name);
        }

        public String speak() {
            return "Meow";
        }
    }

    public static void main(String[] args) {
        Animal[] pets = {new Dog("Rex"), new Cat("Tom")};
        for (Animal a : pets) {
            System.out.println(a);
        }
        System.out.println(pets[0] instanceof Dog);
    }
}
`,
  },
  {
    id: 'exceptions',
    name: 'Exceptions: try, catch, finally',
    code: `public class Main {
    static class InsufficientFundsException extends Exception {
        InsufficientFundsException(String message) {
            super(message);
        }
    }

    static class Account {
        private int balance;

        Account(int balance) {
            this.balance = balance;
        }

        void withdraw(int amount) throws InsufficientFundsException {
            if (amount > balance) {
                throw new InsufficientFundsException("Need " + (amount - balance) + " more");
            }
            balance -= amount;
        }

        int getBalance() {
            return balance;
        }
    }

    public static void main(String[] args) {
        Account acc = new Account(100);
        try {
            acc.withdraw(30);
            acc.withdraw(100);
            System.out.println("not reached");
        } catch (InsufficientFundsException e) {
            System.out.println("Error: " + e.getMessage());
        } finally {
            System.out.println("Balance: " + acc.getBalance());
        }
        int[] data = {1, 2, 3};
        try {
            System.out.println(data[5]);
        } catch (ArrayIndexOutOfBoundsException e) {
            System.out.println("Oops: " + e.getMessage());
        }
    }
}
`,
  },
  {
    id: 'crash',
    name: 'A bug: index out of bounds',
    code: `public class Main {
    public static void main(String[] args) {
        int[] data = {10, 20, 30};
        int total = 0;
        for (int i = 0; i <= data.length; i++) {
            total += data[i];
        }
        System.out.println(total);
    }
}
`,
  },
];
