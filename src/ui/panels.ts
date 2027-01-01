import { esc } from '../core/format';

/** Variables table. Values that changed since the previous step are highlighted. */
export function renderVars(el: HTMLElement, vars: [string, string][], prev: [string, string][] | null): void {
  if (vars.length === 0) {
    el.innerHTML = '<p class="empty">No variables to show on this step.</p>';
    return;
  }
  const before = new Map(prev ?? []);
  el.innerHTML =
    '<table><tbody>' +
    vars
      .map(([name, value]) => {
        const changed = prev !== null && before.get(name) !== value;
        return `<tr class="${changed ? 'changed' : ''}"><th scope="row">${esc(name)}</th><td>${esc(value)}</td></tr>`;
      })
      .join('') +
    '</tbody></table>';
}

export function renderFrames(el: HTMLElement, frames: string[]): void {
  if (frames.length === 0) {
    el.innerHTML = '<p class="empty">Only <code>main</code> is running.</p>';
    return;
  }
  const items = [...frames].reverse().map((f, i) => `<li class="${i === 0 ? 'top' : ''}">${esc(f)}</li>`);
  el.innerHTML = `<ol class="frames">${items.join('')}<li class="base">main</li></ol>`;
}

export function renderOutput(el: HTMLElement, out: string[]): void {
  el.textContent = out.length ? out.join('\n') : '(nothing printed yet)';
  el.classList.toggle('muted', out.length === 0);
}
