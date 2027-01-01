import './styles.css';
import { ALGORITHMS, CATEGORIES, findAlgorithm } from './algos';
import type { Algorithm, Mark, Step } from './core/types';
import { formatNote, esc } from './core/format';
import { parseInput, randomNumbers } from './core/parse';
import { CodePanel } from './ui/codePanel';
import { motion } from './ui/motion';
import { renderFrames, renderOutput, renderVars } from './ui/panels';
import { Player } from './ui/player';
import { createView, type View } from './ui/views';
import { EXAMPLES } from './lab/examples';
import { runJava } from './lab/interpreter';
import { CompileError } from './lab/lexer';
import { LabEditor } from './ui/labEditor';
import { mountBackground } from './ui/background';
import { mountGuide, mountHome } from './ui/pages';
import { LESSON_TOUR, Tour } from './ui/tour';

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error('Missing #' + id);
  return el as T;
};

const ICON = {
  first: '<svg viewBox="0 0 24 24"><path d="M6 5v14M18 6v12l-9-6z" /></svg>',
  prev: '<svg viewBox="0 0 24 24"><path d="M16 6v12l-9-6z" /></svg>',
  next: '<svg viewBox="0 0 24 24"><path d="M8 6v12l9-6z" /></svg>',
  last: '<svg viewBox="0 0 24 24"><path d="M18 5v14M6 6v12l9-6z" /></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="M7 5v14l12-7z" /></svg>',
  pause: '<svg viewBox="0 0 24 24"><path d="M8 5v14M16 5v14" /></svg>',
};

const MARK_LABEL: Record<Mark, string> = {
  compare: 'Comparing',
  swap: 'Swapping',
  sorted: 'Sorted / final place',
  pivot: 'Pivot',
  found: 'Found',
  active: 'Current position',
  min: 'Smallest so far',
  dim: 'Ruled out',
  range: 'Part being worked on',
  lift: 'Key (picked up)',
};

const els = {
  nav: $('nav'),
  title: $('title'),
  summary: $('summary'),
  lead: $('lead'),
  facts: $('facts'),
  inputs: $<HTMLFormElement>('inputs'),
  stage: $('stage'),
  legend: $('legend'),
  badge: $('step-badge'),
  note: $('note'),
  first: $<HTMLButtonElement>('b-first'),
  prev: $<HTMLButtonElement>('b-prev'),
  play: $<HTMLButtonElement>('b-play'),
  next: $<HTMLButtonElement>('b-next'),
  last: $<HTMLButtonElement>('b-last'),
  scrub: $<HTMLInputElement>('scrub'),
  speed: $<HTMLSelectElement>('speed'),
  ideas: $('ideas'),
  vars: $('vars'),
  frames: $('frames'),
  out: $('out'),
  code: $('code'),
  btnMotion: $<HTMLButtonElement>('btn-motion'),
  btnTheme: $<HTMLButtonElement>('btn-theme'),
  btnTour: $<HTMLButtonElement>('btn-tour'),
  menuBtn: $<HTMLButtonElement>('menu-btn'),
  siteNav: $('site-nav'),
  lessonsLink: $<HTMLAnchorElement>('lessons-link'),
  page: $('page'),
  labCard: $('lab-card'),
  labHost: $('lab-editor'),
  labMsg: $('lab-msg'),
  layout: document.querySelector<HTMLElement>('.layout')!,
  stageCard: document.querySelector<HTMLElement>('.stage-card')!,
  dock: document.querySelector<HTMLElement>('.dock')!,
};

type Mode = 'lesson' | 'lab';
let mode: Mode = 'lesson';
let labEditor: LabEditor | null = null;
const LAB_KEY = 'bc-lab-code';

let algo: Algorithm = ALGORITHMS[2];
let steps: Step[] = [];
let view: View | null = null;
const codePanel = new CodePanel(els.code);

els.first.innerHTML = ICON.first;
els.prev.innerHTML = ICON.prev;
els.next.innerHTML = ICON.next;
els.last.innerHTML = ICON.last;

// ---------- playback ----------

function updateTransitionSpeed(): void {
  const ms = motion.on ? Math.min(480, player.delay * 0.5) : 0;
  document.documentElement.style.setProperty('--dur', ms + 'ms');
}

function showStep(i: number): void {
  const s = steps[i];
  if (!s || !view) return;
  view.render(s.state, true);
  codePanel.setLine(s.line);
  els.note.innerHTML = formatNote(s.note);
  els.note.parentElement!.classList.toggle('error', s.error);
  els.badge.textContent = `Step ${i + 1} of ${steps.length}`;
  renderVars(els.vars, s.vars, i > 0 ? steps[i - 1].vars : null);
  renderFrames(els.frames, s.stack);
  renderOutput(els.out, s.out);
  els.scrub.value = String(i);
  els.scrub.style.setProperty('--pct', steps.length > 1 ? (i / (steps.length - 1)) * 100 + '%' : '0%');
  els.first.disabled = els.prev.disabled = i === 0;
  els.next.disabled = els.last.disabled = i >= steps.length - 1;
}

function showPlayState(): void {
  els.play.innerHTML = player.playing
    ? `${ICON.pause}<span>Pause</span>`
    : `${ICON.play}<span>${player.idx >= player.length - 1 && player.length > 1 ? 'Replay' : 'Play'}</span>`;
  els.play.setAttribute('aria-label', player.playing ? 'Pause' : 'Play');
  updateTransitionSpeed();
}

const player = new Player(
  (i) => {
    showStep(i);
    showPlayState();
  },
  showPlayState,
);

els.first.addEventListener('click', () => player.first());
els.prev.addEventListener('click', () => player.prev());
els.next.addEventListener('click', () => player.next());
els.last.addEventListener('click', () => player.last());
els.play.addEventListener('click', () => player.toggle());
els.scrub.addEventListener('input', () => player.scrub(Number(els.scrub.value)));
els.speed.addEventListener('change', () => player.setSpeed(Number(els.speed.value)));

document.addEventListener('keydown', (e) => {
  const t = e.target as HTMLElement;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName) && t.id !== 'scrub') return;
  if (els.layout.hidden || tour.running) return;
  switch (e.key) {
    case ' ':
      if (t.tagName === 'BUTTON') return;
      e.preventDefault();
      player.toggle();
      break;
    case 'ArrowRight':
      e.preventDefault();
      player.next();
      break;
    case 'ArrowLeft':
      e.preventDefault();
      player.prev();
      break;
    case 'Home':
      e.preventDefault();
      player.first();
      break;
    case 'End':
      e.preventDefault();
      player.last();
      break;
  }
});

// ---------- inputs ----------

let valuesText = '';
let targetText = '';
let opsText = '';

function buildInputs(): void {
  const spec = algo.input;
  const form = els.inputs;
  if (spec.kind === 'ops') {
    form.innerHTML = `
      <div class="field grow">
        <div class="label-row">
          <label for="in-main">Operations <span class="hint">type them, or click to add:</span></label>
          <div class="quick">${spec.ops.map((o, i) => `<button type="button" class="btn chip-btn" data-op="${i}">+ ${esc(o.name)}</button>`).join('')}<button type="button" class="btn chip-btn subtle" id="in-clear">Clear</button></div>
        </div>
        <input id="in-main" type="text" spellcheck="false" value="${esc(opsText)}" />
      </div>
      <button class="btn primary" type="submit">Visualize</button>
      <p class="input-msg" id="in-msg" role="alert"></p>`;
    form.querySelectorAll<HTMLButtonElement>('[data-op]').forEach((b) =>
      b.addEventListener('click', () => {
        const o = spec.ops[Number(b.dataset.op)];
        const piece = o.arg ? `${o.name} ${1 + Math.floor(Math.random() * 99)}` : o.name;
        const input = $<HTMLInputElement>('in-main');
        input.value = input.value.trim() ? `${input.value.trim().replace(/[,;]+$/, '')}, ${piece}` : piece;
        input.focus();
      }),
    );
    $('in-clear').addEventListener('click', () => {
      const input = $<HTMLInputElement>('in-main');
      input.value = '';
      input.focus();
    });
  } else {
    form.innerHTML = `
      <div class="field grow">
        <label for="in-main">Numbers <span class="hint">1 to 99, separated by commas</span></label>
        <input id="in-main" type="text" inputmode="numeric" spellcheck="false" value="${esc(valuesText)}" />
      </div>
      ${
        spec.kind === 'search'
          ? `<div class="field narrow"><label for="in-target">Find</label><input id="in-target" type="number" min="1" max="99" value="${esc(targetText)}" /></div>`
          : ''
      }
      <button type="button" class="btn" id="in-random">Random</button>
      <button class="btn primary" type="submit">Visualize</button>
      <p class="input-msg" id="in-msg" role="alert"></p>`;
    $('in-random').addEventListener('click', () => {
      $<HTMLInputElement>('in-main').value = randomNumbers(7);
      run();
    });
  }
}

function readInputs(): void {
  const main = document.getElementById('in-main') as HTMLInputElement | null;
  const target = document.getElementById('in-target') as HTMLInputElement | null;
  if (algo.input.kind === 'ops') opsText = main?.value ?? opsText;
  else valuesText = main?.value ?? valuesText;
  if (target) targetText = target.value;
}

function setMessage(text: string, kind: 'error' | 'info'): void {
  const msg = document.getElementById('in-msg');
  if (!msg) return;
  msg.textContent = text;
  msg.className = 'input-msg ' + (text ? kind : '');
}

els.inputs.addEventListener('submit', (e) => {
  e.preventDefault();
  if (mode === 'lab') runLab();
  else run();
});

// ---------- lessons ----------

function renderLegend(): void {
  let items: [string, string][] = [];
  if (mode === 'lab') items = [['compare', 'Read in this step'], ['swap', 'Written in this step'], ['pointer', 'Index variable (i, j, mid ...)']];
  else if (algo.view === 'array') items = algo.legend.map((m) => [m, MARK_LABEL[m]]);
  else if (algo.view === 'list') items = [['linked', 'Linked node'], ['fresh', 'New, not linked yet'], ['removed', 'Removed']];
  else items = [['live', 'In use'], ['stale', 'Old value (ignored)'], ['empty', 'Empty slot']];
  els.legend.innerHTML = items.map(([cls, label]) => `<span class="lg"><i class="sw sw-${cls}"></i>${esc(label)}</span>`).join('');
}

function run(): void {
  readInputs();
  const spec = algo.input;
  const parsed = parseInput(spec, spec.kind === 'ops' ? opsText : valuesText, targetText);
  if (!parsed.ok) {
    setMessage(parsed.error, 'error');
    return;
  }
  const built = algo.build(parsed.value);
  setMessage(built.notice ?? '', 'info');
  steps = built.steps;
  codePanel.setCode(built.code);
  view = createView(steps);
  els.stage.replaceChildren(view.el);
  els.scrub.max = String(steps.length - 1);
  player.load(steps.length);
}

// ---------- run your own Java ----------

const LAB_TIPS = [
  '**Language:** variables, `if` / `for` / `while` / `switch`, arrays (also 2D), strings, static methods and recursion, classes with constructors and `this`, `static` and inner classes, inheritance (`extends`, `super`, `abstract`, `interface`), `try` / `catch` / `finally`, generics, lambdas.',
  '**Library:** `ArrayList`, `LinkedList`, `Stack`, `Queue`, `Deque`, `PriorityQueue`, `HashMap`, `TreeMap`, `HashSet`, `StringBuilder`, `Scanner`, `Random`, `Math`, `Arrays`, `Collections`.',
  '**Drawn automatically:** arrays as bars, your own `Node` classes as linked lists and trees, collections as boxes, heaps as trees, and maps as hash buckets.',
  '**Not yet:** `enum`, streams, threads, files, anonymous classes. BrainCode tells you clearly when it meets one.',
  'Very long programs stop after 3000 steps so your computer stays fast.',
];

/** Which heading each example sits under in the list. */
function exampleGroup(index: number): string {
  const firstObjects = EXAMPLES.findIndex((x) => x.id === 'linkedlist');
  const firstBug = EXAMPLES.findIndex((x) => x.id === 'crash');
  if (index >= firstBug) return 'Find the bug';
  return index >= firstObjects ? 'Objects and data structures' : 'Basics';
}

const STDIN_KEY = 'bc-lab-input';
function loadStdin(): string {
  try {
    return localStorage.getItem(STDIN_KEY) ?? '';
  } catch {
    return '';
  }
}

function leaveLab(): void {
  mode = 'lesson';
  els.layout.classList.remove('lab-edit');
  els.labCard.hidden = true;
  els.stageCard.hidden = false;
  els.dock.hidden = false;
}

function saveLab(code: string): void {
  try {
    localStorage.setItem(LAB_KEY, code);
  } catch {
    /* storage may be blocked; ignore */
  }
}

function setLabMessage(text: string, kind: 'error' | 'info' = 'error'): void {
  els.labMsg.textContent = text;
  els.labMsg.className = 'lab-msg ' + (text ? kind : '');
}

function buildLabToolbar(): void {
  els.inputs.innerHTML = `
    <div class="field grow">
      <label for="lab-ex">Start from an example</label>
      <select id="lab-ex" class="select">
        ${['Basics', 'Objects and data structures', 'Find the bug']
          .map(
            (g) =>
              `<optgroup label="${g}">${EXAMPLES.map((x, i) => (exampleGroup(i) === g ? `<option value="${x.id}">${esc(x.name)}</option>` : '')).join('')}</optgroup>`,
          )
          .join('')}
        <option value="" selected>My own code</option>
      </select>
    </div>
    <button type="button" class="btn" id="lab-edit" hidden>Edit code</button>
    <button type="submit" class="btn primary" id="lab-run">Visualize my code</button>
    <details class="lab-stdin" id="lab-stdin-wrap">
      <summary>Program input <span class="hint">only needed if your code reads with Scanner</span></summary>
      <textarea id="lab-stdin" rows="3" spellcheck="false" placeholder="Type what the user would type, for example: 5&#10;10 20 30"></textarea>
    </details>
    <p class="input-msg" id="in-msg" role="alert"></p>`;
  const stdin = $<HTMLTextAreaElement>('lab-stdin');
  stdin.value = loadStdin();
  stdin.addEventListener('input', () => {
    try {
      localStorage.setItem(STDIN_KEY, stdin.value);
    } catch {
      /* ignore */
    }
  });
  $('lab-edit').addEventListener('click', showLabEdit);
  const select = $<HTMLSelectElement>('lab-ex');
  select.addEventListener('change', () => {
    const ex = EXAMPLES.find((x) => x.id === select.value);
    if (!ex || !labEditor) return;
    const current = labEditor.value.trim();
    const isExample = EXAMPLES.some((x) => x.code.trim() === current);
    if (!isExample && current && !window.confirm('Replace the code in the editor with this example?')) {
      select.value = '';
      return;
    }
    labEditor.value = ex.code;
    setLabMessage('');
    saveLab(ex.code);
  });
}

function showLabEdit(): void {
  player.pause();
  els.layout.classList.add('lab-edit');
  els.labCard.hidden = false;
  els.stageCard.hidden = true;
  els.dock.hidden = true;
  $('lab-edit').hidden = true;
  $('lab-run').hidden = false;
  $('lab-ex').closest('.field')!.removeAttribute('hidden');
  $('lab-stdin-wrap').hidden = false;
  labEditor?.focus();
}

function showLabRun(): void {
  els.layout.classList.remove('lab-edit');
  els.labCard.hidden = true;
  els.stageCard.hidden = false;
  els.dock.hidden = false;
  $('lab-edit').hidden = false;
  $('lab-run').hidden = true;
  $('lab-ex').closest('.field')!.setAttribute('hidden', '');
  $('lab-stdin-wrap').hidden = true;
}

function runLab(): void {
  if (!labEditor) return;
  const code = labEditor.value;
  saveLab(code);
  if (!code.trim()) {
    setLabMessage('Type or paste some Java code first, or pick an example.');
    return;
  }
  let built;
  try {
    built = runJava(code, document.getElementById('lab-stdin') instanceof HTMLTextAreaElement ? (document.getElementById('lab-stdin') as HTMLTextAreaElement).value : loadStdin());
  } catch (e) {
    if (e instanceof CompileError) {
      setLabMessage(`Line ${e.line + 1}: ${e.message}`);
      labEditor.markError(e.line);
    } else {
      console.error(e);
      setLabMessage('BrainCode hit an unexpected problem while running this code. Try a simpler version, and please report it.');
    }
    showLabEdit();
    return;
  }
  setLabMessage('');
  labEditor.markError(null);
  steps = built.steps;
  codePanel.setCode(built.code);
  view = createView(steps);
  els.stage.replaceChildren(view.el);
  els.scrub.max = String(steps.length - 1);
  showLabRun();
  player.load(steps.length);
}

function selectLab(updateHash = true, exampleId?: string): void {
  player.pause();
  mode = 'lab';
  markNav('lab');
  if (updateHash && location.hash !== '#lab') history.replaceState(null, '', '#lab');
  document.title = 'Run your own Java - BrainCode';
  els.title.textContent = 'Run your own Java';
  els.summary.textContent = 'Type or paste Java. BrainCode runs it one line at a time and draws what happens.';
  els.lead.textContent = els.summary.textContent;
  els.facts.innerHTML = '';
  els.ideas.innerHTML = LAB_TIPS.map((t) => `<li>${formatNote(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')}</li>`).join('');
  els.nav.querySelectorAll<HTMLButtonElement>('button[data-id]').forEach((b) => {
    if (b.dataset.id === 'lab') b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  renderLegend();
  buildLabToolbar();
  if (!labEditor) {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(LAB_KEY);
    } catch {
      /* ignore */
    }
    labEditor = new LabEditor(saved && saved.trim() ? saved : EXAMPLES[0].code, runLab, () => setLabMessage(''));
    els.labHost.replaceChildren(labEditor.el);
  }
  const wanted = exampleId ? EXAMPLES.find((x) => x.id === exampleId) : undefined;
  if (wanted) {
    // Opened from a link such as #lab/bst: load that example and run it straight away.
    labEditor.value = wanted.code;
    saveLab(wanted.code);
  }
  const match = EXAMPLES.find((x) => x.code.trim() === labEditor!.value.trim());
  $<HTMLSelectElement>('lab-ex').value = match ? match.id : '';
  showLabEdit();
  if (wanted) runLab();
}

function selectAlgo(id: string, updateHash = true): void {
  const found = findAlgorithm(id);
  if (!found) return;
  leaveLab();
  markNav('lessons');
  els.lessonsLink.href = '#' + id;
  algo = found;
  const spec = algo.input;
  if (spec.kind === 'ops') opsText = spec.defaultText;
  else valuesText = spec.defaultText;
  targetText = spec.kind === 'search' ? String(spec.defaultTarget) : '';

  if (updateHash && location.hash !== '#' + id) history.replaceState(null, '', '#' + id);
  els.title.textContent = algo.name;
  els.summary.textContent = algo.summary;
  els.lead.textContent = algo.summary;
  els.facts.innerHTML = algo.facts.map(([k, val]) => `<span class="fact"><small>${esc(k)}</small><b>${esc(val)}</b></span>`).join('');
  els.ideas.innerHTML = algo.ideas.map((t) => `<li>${formatNote(t)}</li>`).join('');
  document.title = `${algo.name} - BrainCode`;
  els.nav.querySelectorAll<HTMLButtonElement>('button[data-id]').forEach((b) => {
    if (b.dataset.id === id) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  renderLegend();
  buildInputs();
  run();
}

function buildNav(): void {
  els.nav.innerHTML =
    `<div class="nav-group"><h2>Your own code</h2><button type="button" class="nav-item nav-lab" data-id="lab">Run my Java code</button></div>` +
    CATEGORIES.map(
    (c) =>
      `<div class="nav-group"><h2>${esc(c)}</h2>${ALGORITHMS.filter((a) => a.category === c)
        .map((a) => `<button type="button" class="nav-item" data-id="${a.id}">${esc(a.name)}</button>`)
        .join('')}</div>`,
  ).join('');
  els.nav.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-id]');
    if (!b?.dataset.id) return;
    if (b.dataset.id === 'lab') selectLab();
    else selectAlgo(b.dataset.id);
  });
}

// ---------- theme, motion, help ----------

function applyTheme(theme: 'light' | 'dark'): void {
  document.documentElement.dataset.theme = theme;
  els.btnTheme.textContent = theme === 'dark' ? 'Light mode' : 'Dark mode';
  try {
    localStorage.setItem('bc-theme', theme);
  } catch {
    /* storage may be blocked; ignore */
  }
}

function applyMotion(on: boolean): void {
  motion.on = on;
  document.documentElement.dataset.motion = on ? 'on' : 'off';
  els.btnMotion.textContent = `Animations: ${on ? 'on' : 'off'}`;
  els.btnMotion.setAttribute('aria-pressed', String(on));
  updateTransitionSpeed();
  try {
    localStorage.setItem('bc-motion', on ? 'on' : 'off');
  } catch {
    /* ignore */
  }
}

els.btnTheme.addEventListener('click', () => applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'));
els.btnMotion.addEventListener('click', () => applyMotion(!motion.on));

// ---------- website pages, menu and tour ----------

type Route = 'home' | 'lessons' | 'lab' | 'guide';

function markNav(route: Route): void {
  els.siteNav.querySelectorAll<HTMLAnchorElement>('a[data-route]').forEach((a) => {
    if (a.dataset.route === route) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  els.siteNav.classList.remove('open');
  els.menuBtn.setAttribute('aria-expanded', 'false');
}

let unmountPage: (() => void) | null = null;
const siteBg = mountBackground(document.querySelector<HTMLElement>('.app')!);

function showApp(): void {
  siteBg.setCalm(true);
  unmountPage?.();
  unmountPage = null;
  els.page.hidden = true;
  els.page.replaceChildren();
  els.layout.hidden = false;
}

function showPage(name: 'home' | 'guide'): void {
  siteBg.setCalm(false);
  player.pause();
  unmountPage?.();
  els.layout.hidden = true;
  els.page.hidden = false;
  els.page.replaceChildren();
  els.page.className = `page page-${name}`;
  const deps = { startTour };
  unmountPage = name === 'home' ? mountHome(els.page, deps) : mountGuide(els.page, deps);
  markNav(name);
  document.title = name === 'home' ? 'BrainCode - see how code thinks' : 'How to use BrainCode';
  window.scrollTo(0, 0);
}

const tour = new Tour({
  steps: LESSON_TOUR,
  finishLabel: 'Open Run my Java code',
  onFinish: () => {
    location.hash = '#lab';
  },
});

function startTour(): void {
  if (tour.running) return;
  // The tour points at the real lesson screen, so open a lesson first.
  history.replaceState(null, '', '#bubble-sort');
  openFromHash();
  window.setTimeout(() => tour.start(), 60);
}

els.btnTour.addEventListener('click', startTour);
els.menuBtn.addEventListener('click', () => {
  const open = els.siteNav.classList.toggle('open');
  els.menuBtn.setAttribute('aria-expanded', String(open));
});

// Re-layout (not re-animate) when the stage width changes.
let resizeFrame = 0;
new ResizeObserver(() => {
  cancelAnimationFrame(resizeFrame);
  resizeFrame = requestAnimationFrame(() => view?.relayout());
}).observe(els.stage);

// ---------- start ----------

applyMotion(document.documentElement.dataset.motion !== 'off');
applyTheme((document.documentElement.dataset.theme as 'light' | 'dark') ?? 'light');
buildNav();
/** Decides which page to show from the address: #home, #guide, #lab, #lab/bst or a lesson such as #bubble-sort. */
function openFromHash(): void {
  tour.stop();
  const h = location.hash.slice(1);
  if (h === '' || h === 'home') showPage('home');
  else if (h === 'guide') showPage('guide');
  else if (h === 'lab' || h.startsWith('lab/')) {
    showApp();
    selectLab(false, h.startsWith('lab/') ? h.slice(4) : undefined);
    window.scrollTo(0, 0);
  } else if (findAlgorithm(h)) {
    showApp();
    selectAlgo(h, false);
    window.scrollTo(0, 0);
  } else showPage('home');
}
window.addEventListener('hashchange', openFromHash);
openFromHash();
