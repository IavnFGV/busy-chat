// Цветок: геометрия и цвета из docs/mockups/nezabudka.html, вид «Линии», тон «Один цвет». Правится сначала макет.
// Отсюда берут рисунок и gen.mjs (файлы), и motion.mjs (движение в браузере), поэтому без Node и без document.

export const LIGHT = { bg: '#FBFAF8', ink: '#171513', muted: '#635D57', blue: '#2F6FD0', pink: '#D6478A', eye: '#DD9A12' };
export const DARK = { bg: '#1D1C1B', ink: '#F6F3EF', muted: '#B3ABA3', blue: '#8FBFFF', pink: '#FF9CC8', eye: '#FFD25E' };
export const PLATE = '#1F3F86';   // подложка иконки, «Синяя» из макета

// ---- Рисунок ----
export const HERO = 1, TAU = Math.PI * 2, FIELD = 1024, K = FIELD / 200;   // макет рисует в поле 200
const P = (r, a) => [100 + Math.sin(a) * r, 100 - Math.cos(a) * r];
const n2 = (x) => (x * K).toFixed(2);
const xy = (p) => p.map(n2).join(' ');
const shape = (size) => size <= 16 ? { w: 12, r0: 30, r1: 92, eye: 12 } : size <= 28 ? { w: 9, r0: 28, r1: 94, eye: 10 }
  : size <= 70 ? { w: 5, r0: 26, r1: 96, eye: 9 } : size <= 130 ? { w: 3, r0: 25, r1: 97, eye: 8 } : { w: 2.4, r0: 24, r1: 98, eye: 8 };
const raysFor = (size) => size <= 28 ? 0 : size <= 48 ? 5 : size <= 70 ? 7 : size <= 130 ? 9 : 11;

// a – поворот лепестка, f – насколько он раскрыт вширь, R – докуда достаёт.
function ray(a, f, R, s, k, n) {   // клин: у середины тоньше, к краю толще
  const t = k / (n - 1) * 2 - 1, r0 = s.r0 + 4;
  const end = R - (R - r0) * .2 * Math.abs(t) ** 2.6, from = r0 + (k % 2 ? (R - r0) * .2 : 0);
  const wide = (r) => { const u = (r - r0) / (R - r0); return ((1 - u) ** 2 * .24 + 2 * u * (1 - u) * .64 + u * u * .42) * f; };
  const left = [], right = [];
  let h = 0;
  for (let j = 0; j <= 10; j++) {
    const r = from + (end - from) * j / 10, w = wide(r), d = w / (n - 1) * .56;
    left.push(xy(P(r, a + t * w - d))); right.unshift(xy(P(r, a + t * w + d))); h = r * d;
  }
  return `M${left.join('L')}A${n2(h)} ${n2(h)} 0 0 1 ${right.join('L')}Z`;
}
function petal(a, f, R, s) {
  const q = (r, t) => xy(P(r, a + t * f));
  return `M${q(s.r0, 0)}C${q(s.r0 + 12, -.62)} ${q(R * .72, -.66)} ${q(R * .86, -.4)}C${q(R * .99, -.24)} ${q(R, -.12)} ${q(R, 0)}`
    + `C${q(R, .12)} ${q(R * .99, .24)} ${q(R * .86, .4)}C${q(R * .72, .66)} ${q(s.r0 + 12, .62)} ${q(s.r0, 0)}Z`;
}
// Контуры одного лепестка: open – от бутона (0) до раскрытого (1), swing – наклон.
export function petalPaths(size, i, { open = 1, swing = 0 } = {}) {
  const s = shape(size), n = raysFor(size), a = i * TAU / 5 + swing, f = .22 + .78 * open, R = s.r0 + (s.r1 - s.r0) * (.5 + .5 * open);
  return n ? Array.from({ length: n }, (_, k) => ray(a, f, R, s, k, n)) : [petal(a, f, R, s)];
}
// size – для какой величины рисунок: чем мельче, тем меньше деталей. mono – один цвет, без глазка.
export function flower(size, colors, mono) {
  const s = shape(size), out = [];
  for (let i = 0; i < 5; i++) {
    const color = mono ?? (i === HERO ? colors.pink : colors.blue);
    const paint = raysFor(size) ? `fill="${color}"` : `fill="${color}" fill-opacity=".2" stroke="${color}" stroke-width="${n2(s.w)}" stroke-linejoin="round"`;
    for (const d of petalPaths(size, i)) out.push(`<path ${paint} d="${d}"/>`);
  }
  if (!mono) out.push(`<circle cx="${FIELD / 2}" cy="${FIELD / 2}" r="${n2(s.eye)}" fill="${colors.eye}"/>`);
  return out.join('\n');
}
export const svg = (body, w = FIELD, h = w) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">\n${body}\n</svg>\n`;
export const placed = (body, x, y, side, extra = '') =>
  `<g transform="translate(${x} ${y}) scale(${side / FIELD})"${extra}>\n${body}\n</g>`;
export const ICON = 66;   // для подложки: лучей меньше, иконку видят мелкой
export const plate = (size, round) => `<rect width="${size}" height="${size}" rx="${size * round}" fill="${PLATE}"/>`;
export const icon = (size, share, round) => svg(plate(size, round) + '\n'
  + placed(flower(ICON, DARK), size * (1 - share) / 2, size * (1 - share) / 2, size * share), size);
export const logo = () => icon(1024, .76, .22);   // с подложкой: виден и на светлом, и на тёмном
