# BrainCode

Watch Java algorithms and data structures run step by step. The Java code, the animated picture, the variables, the call stack and a plain-English sentence all move together.

## The website

| Address | Page |
|---|---|
| `#home` | Landing page with a live demo, how it works, features and all lessons |
| `#bubble-sort` (and the other lesson names) | A lesson |
| `#lab` | Run your own Java |
| `#lab/bst` | Opens an example in Run your own Java and runs it straight away (any example id works) |
| `#guide` | "How to use": a mini lesson you can step through, clickable controls and colours, examples, FAQ |

The **Take the tour** button (top bar, home page and guide) starts a 10-step guided tour. It lights up the real parts of a lesson and waits for you to click Next once. The menu collapses into a Menu button on phones.

## Logo

The logo is two circuit-brain halves with a `<` bracket in the left one and a `>` in the right one. All files are in `public/brand/`:

| File | Use |
|---|---|
| `logo.svg`, `logo-512.png` | The brain alone, for light backgrounds |
| `logo-dark.svg`, `logo-dark-512.png` | The brain alone, for dark backgrounds |
| `logo-with-name.svg` / `.png` (and `-dark`) | Brain plus the name, for headers and documents |
| `app-icon.svg`, `app-icon-192.png`, `app-icon-512.png` | Rounded app icon (home screens, social profiles) |

The website uses a theme-aware copy defined once in `index.html` (`#bc-logo`), so it switches colour with light and dark mode. The tab icon is `public/favicon.svg`. The SVG files with the name use the system font "Segoe UI" and fall back to another sans-serif; use the PNG versions when the exact lettering matters.

## Run it

```
npm install
npm run dev        # open the address it prints (usually http://localhost:5173)
```

Other commands:

```
npm test           # checks every algorithm against a reference answer
npm run build      # production build into dist/ (works from any folder, no server logic)
npm run preview    # serve the build locally
```

On Windows PowerShell, if `npm` is blocked by the execution policy, use `npm.cmd` instead.

## What is inside

| Group | Topics |
|---|---|
| **Run my Java code** | Paste or type your own Java. It runs one line at a time and is drawn automatically. |
| Searching | Linear Search, Binary Search |
| Sorting | Bubble, Selection, Insertion, Merge, Quick |
| Data structures | Stack, Queue (circular array), Singly Linked List |

Every topic shows real Java. The highlighted line is the line that is running. Inputs can be changed (numbers, or a list of operations such as `push 5, pop, peek`).

### Run my Java code

BrainCode contains its own Java interpreter (`src/lab`), written in TypeScript. It runs in the browser: no server, no JDK needed.

- **Language:** `int long double boolean char String`, arrays (also 2D), `if for while do switch` (also the `->` form), `break/continue`; static methods and recursion; **classes and objects** (constructors, `this`, fields, static and inner classes, `extends`, `super`, `abstract`, `interface` with default methods, `instanceof`, casts, `toString/equals/hashCode`); **`try/catch/finally`** and your own exception classes; generics; lambdas and method references. Java's rules are followed (integer division, 32-bit overflow, exceptions such as `ArrayIndexOutOfBoundsException`, compile errors such as "possible lossy conversion").
- **Library:** `ArrayList`, `LinkedList`, `Vector`, `Stack`, `ArrayDeque`, `Queue`, `Deque`, `PriorityQueue`, `HashMap`, `LinkedHashMap`, `TreeMap`, `HashSet`, `LinkedHashSet`, `TreeSet`, `StringBuilder`, `Scanner` (type the input in the "Program input" box), `Random` (same numbers as Java for a given seed), `Math`, `Arrays`, `Collections`, `List.of`, `Objects`, `Comparator`, string methods, `printf`. `HashMap`/`HashSet` print in the same order as real Java.
- **Drawn automatically:** arrays as bars (reads in yellow, writes in red, index variables like `i`/`j`/`mid` as pointers); a class with a link to itself (`Node next`) as a **linked list**; a class with `left`/`right` as a **binary tree**; `ArrayList`, `Stack`, `Queue`, `Deque` as boxes; `PriorityQueue` as a **heap tree**; `HashMap`/`HashSet` as **hash buckets**; `TreeMap` as sorted rows. Up to three pictures are shown at once. Plain variables become cards when there is nothing else to draw. The Variables panel, call stack and output update on every step.
- **Not yet:** `enum`, streams, threads, files, anonymous classes, `Iterator`, varargs, labeled `break`. BrainCode shows a clear message with the line number.
- **Safety:** programs stop after 3000 steps or when they run too long, so an endless loop cannot freeze the page.
- **Accuracy:** the tests run about 40 programs on a real JDK (when one is installed) and compare the output with BrainCode's. `long` is exact only up to 2^53. `==` on boxed `Integer` objects compares values (Java compares references for numbers above 127).

## Light on the laptop

- No framework, no canvas or WebGL, no backend. About 22 KB of JavaScript (gzipped).
- Animations are CSS transitions on `transform`, `height` and `opacity` only.
- Playback uses a timer between steps, so the page is idle when paused.
- "Animations: off" in the top bar (or the OS "reduce motion" setting) turns all motion off.

## How it is built

- `src/lab/*`: the Java interpreter (lexer, parser, interpreter, library) and the example programs.
- `src/algos/*`: one file per topic. It holds the Java source and a step generator. Each step records the Java line, an explanation, the variables, the call stack, the output and a snapshot of the picture.
- `src/core/*`: step recorder, input parsing, Java highlighting.
- `src/ui/*`: code panel, player, panels, and the four views (array, stack, queue, linked list).
- `tests/*`: unit tests (random inputs, edge cases, overflow/underflow, wrap-around).

## Adding a new topic

1. Copy a file in `src/algos/` with the same view type.
2. Write the Java as a string, record steps with `r.step(line, note, vars)`.
3. Add it to `src/algos/index.ts`.

## Current limits

- The built-in lessons use 2 to 12 numbers (1 to 99) so everything stays readable. Your own programs can use any size, but arrays longer than 24 items are not drawn (their values stay in the Variables panel).
- Your own linked structures are drawn when a class links to itself with one field (list) or two fields (tree). A node with a list of children, or a graph with many links, is shown only in the Variables panel.
