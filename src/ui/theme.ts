/**
 * Light / dark theme. Default follows the phone; the topbar button switches
 * and the choice is remembered. Sets <html data-theme> and the status-bar color.
 */
import { icon } from './icons';

export type Theme = 'light' | 'dark';

const KEY = 'trip-planner.theme';
const media = matchMedia('(prefers-color-scheme: dark)');
const listeners = new Set<(t: Theme) => void>();

export function currentTheme(): Theme {
  const saved = localStorage.getItem(KEY);
  if (saved === 'light' || saved === 'dark') return saved;
  return media.matches ? 'dark' : 'light';
}

function apply(): void {
  const t = currentTheme();
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'dark' ? '#15171a' : '#f4f5f2');
  const btn = document.querySelector('#theme-btn');
  if (btn) btn.innerHTML = icon(t === 'dark' ? 'sun' : 'moon');
  listeners.forEach((fn) => fn(t));
}

export function toggleTheme(): void {
  localStorage.setItem(KEY, currentTheme() === 'dark' ? 'light' : 'dark');
  apply();
}

export function onThemeChange(fn: (t: Theme) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function initTheme(): void {
  media.addEventListener('change', apply);
  document.querySelector('#theme-btn')?.addEventListener('click', toggleTheme);
  apply();
}
