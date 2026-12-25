import { smooth } from '../../../brand/moves.mjs';

// Общие движения Делового сада, которых нет у цветка: имена и числа из data/timings.json (busy-garden, b900709),
// где какое – таблица в docs/branding.md. css – та же плавность для стилей.
const inOutCubic = (t) => t < .5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2;
export const damped = (t) => 6 * (1 - t) ** 2 * Math.sin(5 * Math.PI * t);
export const TIMES = {
  bar: { seconds: .24, ease: inOutCubic, css: 'cubic-bezier(.65, 0, .35, 1)' },
  glyph: { seconds: .35, ease: smooth, css: 'cubic-bezier(.33, 0, .67, 1)' },
  colours: { seconds: .4, ease: smooth, css: 'cubic-bezier(.33, 0, .67, 1)' },   // sign-colours
  hover: { seconds: .6, ease: smooth, css: 'cubic-bezier(.33, 0, .67, 1)' },
  shake: { seconds: .4, ease: damped, css: 'linear' },
};
export const still = matchMedia('(prefers-reduced-motion: reduce)');
const appear = ({ seconds, ease }, rise) => ({
  duration: still.matches ? 0 : seconds * 1000, easing: ease,
  css: (t, u) => `opacity: ${t}` + (rise ? `; transform: translateY(${u * rise}px)` : ''),
});
export const page = () => appear(TIMES.bar, 8);      // PG-1: новая страница проявляется и чуть поднимается
export const words = () => appear(TIMES.glyph, 0);   // ST-1: новые слова проявляются
