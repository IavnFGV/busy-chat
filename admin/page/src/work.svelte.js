import { feel } from './mood.svelte.js';

// Одно дело за раз: пока ждём ответа, второе нажатие ничего не делает. Не вышло – trouble для Trouble.svelte.
export function worker() {
  let busy = $state(false), trouble = $state(null);
  async function run(action, retry = () => run(action)) {
    if (busy) return;
    busy = true; trouble = null; feel('wait');
    try { await action(); } catch (error) { trouble = { kind: error.kind ?? 'broken', retry }; feel('shake'); } finally { busy = false; }
  }
  return { run, get busy() { return busy; }, get trouble() { return trouble; }, forget() { trouble = null; } };
}
// Появился новый экран – программа чтения с экрана услышит заголовок.
export const focused = (node) => node.focus({ preventScroll: true });
export const moment = (seconds) => new Date(seconds * 1000).toLocaleString('ru', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).replace(' в ', ', ');
