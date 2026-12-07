/** Small DOM helpers. All user/trip text goes through `esc` before innerHTML. */

export const $ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document): T =>
  root.querySelector(sel) as T;

export function esc(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
}

let toastTimer: number | undefined;
export function toast(msg: string): void {
  let el = document.querySelector<HTMLElement>('.toast');
  if (!el) {
    el = document.createElement('div');
    el.className = 'toast';
    document.body.append(el);
  }
  el.textContent = msg;
  el.classList.add('toast--on');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el!.classList.remove('toast--on'), 2600);
}

// ---- bottom sheet ------------------------------------------------------

export function openSheet(html: string, onMount?: (body: HTMLElement) => void): void {
  const sheet = $('#sheet');
  const body = $('#sheet-body');
  body.innerHTML = html;
  sheet.hidden = false;
  requestAnimationFrame(() => sheet.classList.add('sheet--open'));
  onMount?.(body);
}

export function closeSheet(): void {
  const sheet = $('#sheet');
  sheet.classList.remove('sheet--open');
  setTimeout(() => (sheet.hidden = true), 200);
}

document.addEventListener('click', (e) => {
  if ((e.target as HTMLElement).closest('[data-close]')) closeSheet();
});

// ---- view cleanup -------------------------------------------------------
// A view that holds resources (a WebGL map, an animation) registers a
// cleanup; the router runs them all before rendering the next view.

const leaveFns: Array<() => void> = [];
export function onLeave(fn: () => void): void {
  leaveFns.push(fn);
}
export function runLeave(): void {
  leaveFns.splice(0).forEach((fn) => fn());
}
