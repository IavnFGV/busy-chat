import { HERO, TAU } from './flower.mjs';

// Движения Незабудки: формулы и времена, без страницы и без кадров. Берут их motion.mjs (чат) и admin/page (страничка
// админ-бота). Формулы – из states макета docs/mockups/nezabudka.html, время в секундах, i – номер лепестка.
export const ease = (t) => t < 0 ? 0 : t > 1 ? 1 : 1 - (1 - t) ** 3;
export const smooth = (t) => t * t * (3 - 2 * t);
export const spring = (t) => t <= 0 ? 0 : t >= 1 ? 1 : 1 - Math.cos(t * TAU * 1.25) * (1 - t) ** 2;

// Раскрывается по кругу, розовый последним. Ветер: FADE – за сколько набирает силу и стихает, TOUCH – сколько дует от касания.
export const OPENING = 4 * .14 + .7, FADE = .6, TOUCH = 1500, NEWS = 1.1;
export const opening = (t, i) => ease((t - (i - HERO + 4) % 5 * .14) / .7);
export const sway = (t, i, strength) => .05 * smooth(strength) * Math.sin(t * 2.4 + i * .5);
export const states = {
  type: (t) => (i) => { const p = ((t / 1.5 - i / 5) % 1 + 1) % 1; return { open: p < .4 ? 1 - .45 * Math.sin(p / .4 * Math.PI) : 1 }; },
  call: (t) => (i) => { const c = t % 2, k = c < 1.1 ? Math.sin(c / 1.1 * TAU * 3) * (1 - c / 1.1) : 0; return { swing: k * (i === HERO ? .3 : .13) }; },
  msg: (t) => (i) => i === HERO ? { open: spring(t / NEWS) } : {},
};
