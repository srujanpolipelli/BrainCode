import { CATEGORIES, ALGORITHMS } from '../algos';
import { esc } from '../core/format';
import { EXAMPLES } from '../lab/examples';
import { HeroDemo, MiniLesson } from './demos';

export interface PageDeps {
  startTour(): void;
}

const ICONS: Record<string, string> = {
  step: '<circle cx="12" cy="12" r="9"/><path d="M10 8l6 4-6 4z"/>',
  code: '<path d="M8 8l-5 4 5 4M16 8l5 4-5 4M14 5l-4 14"/>',
  shapes: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><circle cx="17.5" cy="6.5" r="3.5"/><path d="M4 21l4-7 4 7z"/><path d="M15 15h6v6h-6z"/>',
  chat: '<path d="M21 12a8 8 0 01-11.6 7.1L3 21l1.9-5.4A8 8 0 1121 12z"/>',
  bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
};
const icon = (name: string): string =>
  `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>`;

const FEATURES: [string, string, string][] = [
  ['step', 'See every step', 'Play, pause, step forward and back. Nothing happens too fast to follow.'],
  ['chat', 'Plain-English sentences', 'Each step says what the line does, using the real values from your example.'],
  ['shapes', 'Draws your data', 'Arrays, linked lists, trees, stacks, queues, heaps and hash maps appear by themselves.'],
  ['code', 'Run your own Java', 'Paste a program with classes, collections and exceptions. No setup, no compiler.'],
  ['bolt', 'Light on any laptop', 'Plain HTML and CSS, no heavy graphics. It stays smooth on older machines.'],
  ['shield', 'Private by design', 'Your code runs inside your browser tab. Nothing is uploaded and there is no sign-up.'],
];

export function mountHome(root: HTMLElement, deps: PageDeps): () => void {
  const topics = CATEGORIES.map(
    (c) => `
      <div class="topic-group">
        <h3>${esc(c)}</h3>
        <div class="topic-grid">
          ${ALGORITHMS.filter((a) => a.category === c)
            .map(
              (a) => `<a class="topic" href="#${a.id}"><strong>${esc(a.name)}</strong><span>${esc(a.summary)}</span><em>Open lesson →</em></a>`,
            )
            .join('')}
        </div>
      </div>`,
  ).join('');

  root.innerHTML = `
    <section class="hero">
      <div class="hero-text">
        <p class="eyebrow">Free · runs in your browser · no install</p>
        <h1>Learn code <span class="grad">step by step</span>.</h1>
        <p class="hero-lead">BrainCode runs Java one line at a time and draws what happens: arrays, linked lists, trees, stacks, queues and maps. Every step comes with a sentence anyone can follow.</p>
        <div class="cta-row">
          <a class="btn primary lg" href="#lab">Run my Java code</a>
          <a class="btn lg" href="#bubble-sort">Explore lessons</a>
          <button type="button" class="btn ghost lg" data-action="tour">Take the 1-minute tour</button>
        </div>
        <ul class="trust">
          <li>${ALGORITHMS.length} ready-made lessons</li>
          <li>${EXAMPLES.length} example programs</li>
          <li>No sign-up</li>
        </ul>
      </div>
      <div class="demo-card" id="hero-demo" role="img" aria-label="A live preview: bubble sort running on six numbers"></div>
    </section>

    <section class="section" aria-labelledby="how-h">
      <h2 id="how-h">How it works</h2>
      <ol class="steps3">
        <li><span class="num">1</span><h3>Pick a lesson or paste code</h3><p>Choose sorting, searching or a data structure, or type your own Java program.</p></li>
        <li><span class="num">2</span><h3>Press play</h3><p>The highlighted Java line moves while the picture changes. Step back whenever you like.</p></li>
        <li><span class="num">3</span><h3>Read the sentence</h3><p>Under the picture, one plain sentence explains why that line ran.</p></li>
      </ol>
    </section>

    <section class="section" aria-labelledby="feat-h">
      <h2 id="feat-h">Made for learning</h2>
      <div class="cards">
        ${FEATURES.map(([ic, t, d]) => `<article class="card">${icon(ic)}<h3>${esc(t)}</h3><p>${esc(d)}</p></article>`).join('')}
      </div>
    </section>

    <section class="section" aria-labelledby="topics-h">
      <h2 id="topics-h">Lessons</h2>
      ${topics}
    </section>

    <section class="cta-band">
      <div>
        <h2>Got a program that confuses you?</h2>
        <p>Paste it, press Visualize, and watch it run step by step.</p>
      </div>
      <a class="btn primary lg" href="#lab">Run my Java code</a>
    </section>`;

  const demo = new HeroDemo(root.querySelector<HTMLElement>('#hero-demo')!);
  const onClick = (e: Event): void => {
    if ((e.target as HTMLElement).closest('[data-action="tour"]')) deps.startTour();
  };
  root.addEventListener('click', onClick);
  return () => {
    demo.destroy();
    root.removeEventListener('click', onClick);
  };
}

// ---------- How to use ----------

interface Control {
  id: string;
  label: string;
  title: string;
  text: string;
  keys: string[];
  keyLabel: string;
}

const CONTROLS: Control[] = [
  { id: 'first', label: '⏮', title: 'Start', text: 'Jump back to step 1 and begin again.', keys: ['Home'], keyLabel: 'Home' },
  { id: 'prev', label: '◀', title: 'Previous step', text: 'Go one step back. Use it when you missed something.', keys: ['ArrowLeft'], keyLabel: '←' },
  { id: 'play', label: '▶', title: 'Play / Pause', text: 'Runs the steps one after another. Press again to pause on the step you want to study.', keys: [' '], keyLabel: 'Space' },
  { id: 'next', label: '▶|', title: 'Next step', text: 'Go one step forward. This is the best way to learn: one step, one sentence.', keys: ['ArrowRight'], keyLabel: '→' },
  { id: 'last', label: '⏭', title: 'End', text: 'Jump to the last step to see the final result.', keys: ['End'], keyLabel: 'End' },
];

const LEGEND: { cls: string; name: string; text: string }[] = [
  { cls: 'compare', name: 'Yellow', text: 'A value is being looked at: read, or compared with another one.' },
  { cls: 'swap', name: 'Red', text: 'A value is being changed: written, or swapped with a neighbour.' },
  { cls: 'sorted', name: 'Green', text: 'Finished. This value is in its final place (in the sorting lessons).' },
  { cls: 'pointer', name: 'Purple tag', text: 'An index variable such as i, j or mid. It tells you which position the code is working on.' },
  { cls: 'fresh', name: 'Dashed box', text: 'A new node that is not linked into the list yet, or one that was just removed.' },
  { cls: 'stale', name: 'Faded box', text: 'An old value left behind in memory. It is ignored, but still there, as in real Java.' },
];

const FAQ: [string, string][] = [
  ['Do I need to install Java?', 'No. BrainCode has its own Java interpreter that runs in your browser. You only need a modern browser.'],
  ['Is my code sent anywhere?', 'No. Your program runs inside this page on your computer. Nothing is uploaded and there are no accounts.'],
  ['Which Java features work?', 'Variables, loops, arrays, strings, methods and recursion, classes and objects, inheritance and interfaces, try/catch, generics, lambdas, and the common collections (ArrayList, Stack, Queue, HashMap, PriorityQueue and more). Enums, streams, threads and files are not supported yet.'],
  ['What does "not supported yet" mean?', 'You used something BrainCode cannot run yet. The message names it and the line number. Usually you can write the same idea with a simpler feature.'],
  ['Why does my program stop after 3000 steps?', 'That keeps your laptop fast and stops endless loops from freezing the page. Try a smaller input, such as fewer numbers.'],
  ['Will it run on my old laptop?', 'Yes. BrainCode uses plain HTML and CSS and almost no graphics power. You can also turn animations off in the top bar.'],
  ['The picture is not what I expected. Why?', 'BrainCode draws what your code really does, so it can reveal bugs. Step through slowly and compare each sentence with what you meant to write.'],
];

const GUIDE_EXAMPLES: [string, string][] = [
  ['bubble', 'Watch bars swap places while a sort runs.'],
  ['linkedlist', 'Your own Node class becomes a linked list.'],
  ['bst', 'A tree grows as numbers are inserted.'],
  ['hashmap', 'See the bucket every key lands in.'],
  ['queue', 'Breadth-first search with a Queue.'],
  ['exceptions', 'Follow try, catch and finally.'],
];

export function mountGuide(root: HTMLElement, deps: PageDeps): () => void {
  const examples = GUIDE_EXAMPLES.map(([id, text]) => {
    const ex = EXAMPLES.find((e) => e.id === id);
    return ex ? `<a class="ex-card" href="#lab/${ex.id}"><strong>${esc(ex.name)}</strong><span>${esc(text)}</span><em>Run it →</em></a>` : '';
  }).join('');

  root.innerHTML = `
    <section class="page-head">
      <p class="eyebrow">How to use BrainCode</p>
      <h1>Learn it in one minute</h1>
      <p class="hero-lead">Try everything on this page. The buttons below really work.</p>
      <div class="cta-row">
        <button type="button" class="btn primary lg" data-action="tour">Start the guided tour</button>
        <a class="btn lg" href="#lab">Jump to Run my Java code</a>
      </div>
    </section>

    <section class="section" aria-labelledby="g1">
      <h2 id="g1">1. Try a lesson right here</h2>
      <p class="sec-lead">Press <b>Next step</b> and watch three things change together: the bars, the sentence and the highlighted Java line.</p>
      <div class="playground" id="playground"></div>
    </section>

    <section class="section" aria-labelledby="g2">
      <h2 id="g2">2. The controls</h2>
      <p class="sec-lead">Click a control, or press the matching key on your keyboard.</p>
      <div class="ctrl-box">
        <div class="ctrl-row" id="ctrl-row" role="group" aria-label="Playback controls">
          ${CONTROLS.map((c) => `<button type="button" class="keycap" data-c="${c.id}"><span class="kc-sym">${c.label}</span><small>${esc(c.keyLabel)}</small></button>`).join('')}
        </div>
        <p class="ctrl-caption" id="ctrl-caption" aria-live="polite"></p>
        <p class="ctrl-extra">Also: drag the <b>slider</b> to jump to any step, and use the <b>speed</b> menu to slow things down.</p>
      </div>
    </section>

    <section class="section" aria-labelledby="g3">
      <h2 id="g3">3. What the colours mean</h2>
      <p class="sec-lead">Click a colour to see what it stands for.</p>
      <div class="legend-box">
        <div class="legend-chips" id="legend-chips" role="group" aria-label="Colours">
          ${LEGEND.map((l, i) => `<button type="button" class="lg-chip" data-l="${i}"><i class="sw sw-${l.cls}"></i>${esc(l.name)}</button>`).join('')}
        </div>
        <p class="legend-text" id="legend-text" aria-live="polite"></p>
      </div>
    </section>

    <section class="section" aria-labelledby="g4">
      <h2 id="g4">4. Run your own Java</h2>
      <p class="sec-lead">Click an example to open it and see it run. Then change it and press <b>Visualize</b>.</p>
      <div class="ex-grid">${examples}</div>
      <ol class="mini-steps">
        <li>Open <a href="#lab">Run my Java code</a> and type or paste a program.</li>
        <li>Press <b>Visualize my code</b> (or <kbd>Ctrl</kbd> + <kbd>Enter</kbd>).</li>
        <li>If something is wrong, BrainCode points at the line and explains it. Fix it and try again.</li>
      </ol>
    </section>

    <section class="section" aria-labelledby="g5">
      <h2 id="g5">Questions people ask</h2>
      <div class="faq">
        ${FAQ.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}
      </div>
    </section>

    <section class="cta-band">
      <div><h2>Ready?</h2><p>Take the guided tour on a real lesson, or go straight to your own code.</p></div>
      <div class="cta-row"><button type="button" class="btn lg" data-action="tour">Guided tour</button><a class="btn primary lg" href="#lab">Run my Java code</a></div>
    </section>`;

  new MiniLesson(root.querySelector<HTMLElement>('#playground')!);

  // controls explorer
  const caption = root.querySelector<HTMLElement>('#ctrl-caption')!;
  const caps = [...root.querySelectorAll<HTMLButtonElement>('.keycap')];
  const selectControl = (c: Control, pulse: boolean): void => {
    caps.forEach((b) => b.classList.toggle('on', b.dataset.c === c.id));
    caption.innerHTML = `<b>${esc(c.title)}.</b> ${esc(c.text)} <span class="muted">Shortcut: <kbd>${esc(c.keyLabel)}</kbd></span>`;
    if (pulse) {
      const b = caps.find((x) => x.dataset.c === c.id)!;
      b.classList.remove('pulse');
      void b.offsetWidth;
      b.classList.add('pulse');
    }
  };
  selectControl(CONTROLS[3], false);
  root.querySelector('#ctrl-row')!.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('.keycap');
    const c = CONTROLS.find((x) => x.id === b?.dataset.c);
    if (c) selectControl(c, false);
  });
  const onKey = (e: KeyboardEvent): void => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target as HTMLElement;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName)) return;
    const c = CONTROLS.find((x) => x.keys.includes(e.key));
    if (!c) return;
    if (e.key === ' ' && t.tagName === 'BUTTON') return;
    if (['ArrowLeft', 'ArrowRight', 'Home', 'End', ' '].includes(e.key)) e.preventDefault();
    selectControl(c, true);
  };
  document.addEventListener('keydown', onKey);

  // legend explorer
  const legendText = root.querySelector<HTMLElement>('#legend-text')!;
  const chips = [...root.querySelectorAll<HTMLButtonElement>('.lg-chip')];
  const selectLegend = (i: number): void => {
    chips.forEach((b, k) => b.classList.toggle('on', k === i));
    legendText.textContent = LEGEND[i].text;
  };
  selectLegend(0);
  root.querySelector('#legend-chips')!.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('.lg-chip');
    if (b) selectLegend(Number(b.dataset.l));
  });

  const onClick = (e: Event): void => {
    if ((e.target as HTMLElement).closest('[data-action="tour"]')) deps.startTour();
  };
  root.addEventListener('click', onClick);
  return () => {
    document.removeEventListener('keydown', onKey);
    root.removeEventListener('click', onClick);
  };
}
