// Создаёт brand/gen.mjs, руками не править.
(() => {
// Цветок: геометрия и цвета из docs/mockups/nezabudka.html, вид «Линии», тон «Один цвет». Правится сначала макет.
// Отсюда берут рисунок и gen.mjs (файлы), и motion.mjs (движение в браузере), поэтому без Node и без document.

const LIGHT = { bg: '#FBFAF8', ink: '#171513', muted: '#635D57', blue: '#2F6FD0', pink: '#D6478A', eye: '#DD9A12' };
const DARK = { bg: '#1D1C1B', ink: '#F6F3EF', muted: '#B3ABA3', blue: '#8FBFFF', pink: '#FF9CC8', eye: '#FFD25E' };
const PLATE = '#1F3F86';   // подложка иконки, «Синяя» из макета

// ---- Рисунок ----
const HERO = 1, TAU = Math.PI * 2, FIELD = 1024, K = FIELD / 200;   // макет рисует в поле 200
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
function petalPaths(size, i, { open = 1, swing = 0 } = {}) {
  const s = shape(size), n = raysFor(size), a = i * TAU / 5 + swing, f = .22 + .78 * open, R = s.r0 + (s.r1 - s.r0) * (.5 + .5 * open);
  return n ? Array.from({ length: n }, (_, k) => ray(a, f, R, s, k, n)) : [petal(a, f, R, s)];
}
// size – для какой величины рисунок: чем мельче, тем меньше деталей. mono – один цвет, без глазка.
function flower(size, colors, mono) {
  const s = shape(size), out = [];
  for (let i = 0; i < 5; i++) {
    const color = mono ?? (i === HERO ? colors.pink : colors.blue);
    const paint = raysFor(size) ? `fill="${color}"` : `fill="${color}" fill-opacity=".2" stroke="${color}" stroke-width="${n2(s.w)}" stroke-linejoin="round"`;
    for (const d of petalPaths(size, i)) out.push(`<path ${paint} d="${d}"/>`);
  }
  if (!mono) out.push(`<circle cx="${FIELD / 2}" cy="${FIELD / 2}" r="${n2(s.eye)}" fill="${colors.eye}"/>`);
  return out.join('\n');
}
const svg = (body, w = FIELD, h = w) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">\n${body}\n</svg>\n`;
const placed = (body, x, y, side, extra = '') =>
  `<g transform="translate(${x} ${y}) scale(${side / FIELD})"${extra}>\n${body}\n</g>`;
const ICON = 66;   // для подложки: лучей меньше, иконку видят мелкой
const plate = (size, round) => `<rect width="${size}" height="${size}" rx="${size * round}" fill="${PLATE}"/>`;
const icon = (size, share, round) => svg(plate(size, round) + '\n'
  + placed(flower(ICON, DARK), size * (1 - share) / 2, size * (1 - share) / 2, size * share), size);
const logo = () => icon(1024, .76, .22);   // с подложкой: виден и на светлом, и на тёмном


// Оживляет логотип: при появлении лепестки раскрываются, под мышью, при касании и при фокусе их качает ветерок.
// Формулы – states.open и states.rest макета. Не вышло что-то – остаётся обычная картинка.
const LOGO = 'img[src$="/brand/logo.svg"]', OPENING = 4 * .14 + .7, FADE = .6, TOUCH = 1500;
const still = matchMedia('(prefers-reduced-motion: reduce)');
const live = new Map();   // картинка Element → её живой цветок
const ease = (t) => t < 0 ? 0 : t > 1 ? 1 : 1 - (1 - t) ** 3;
const smooth = (t) => t * t * (3 - 2 * t);

function enliven(img) {
  const holder = document.createElement('div');
  holder.innerHTML = logo();
  const svg = holder.firstElementChild, paths = [...svg.querySelectorAll('path')], link = img.closest('a, button');
  svg.setAttribute('class', 'brand-flower');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Незабудка');
  let opened = 0, wind = 0, time = 0, last = 0, frame = 0, timer = 0;
  const blowing = new Set();   // откуда дует: мышь, фокус, касание

  const draw = () => {
    const d = [0, 1, 2, 3, 4].flatMap((i) => petalPaths(ICON, i, {
      open: ease((opened - (i - HERO + 4) % 5 * .14) / .7),
      swing: .05 * smooth(wind) * Math.sin(time * 2.4 + i * .5),
    }));
    paths.forEach((path, k) => path.setAttribute('d', d[k]));
  };
  const tick = (now) => {
    try {
      const step = Math.min((now - last) / 1000, .05);   // после свёрнутой вкладки – без скачка
      last = now;
      opened = Math.min(opened + step, OPENING);
      time += step;
      wind = Math.max(0, Math.min(1, wind + (blowing.size ? step : -step) / FADE));
      draw();
      if (opened < OPENING || wind > 0 || blowing.size) frame = requestAnimationFrame(tick);
      else rest();
    } catch { watch.disconnect(); remove(); }
  };
  const rest = () => { cancelAnimationFrame(frame); frame = 0; time = 0; svg.removeAttribute('data-moving'); };
  const run = () => {
    if (frame) return;
    last = performance.now();
    svg.setAttribute('data-moving', '');
    frame = requestAnimationFrame(tick);
  };
  const blow = (from, on) => { if (on) { blowing.add(from); run(); } else blowing.delete(from); };
  const focus = () => blow('focus', link.matches(':focus-visible')), blur = () => blow('focus', false);
  function remove() {
    rest(); clearTimeout(timer);
    link?.removeEventListener('focus', focus); link?.removeEventListener('blur', blur);
    svg.remove(); img.style.display = '';
  }

  svg.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') blow('mouse', true); });
  svg.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') blow('mouse', false); });
  svg.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') return;
    clearTimeout(timer); blow('touch', true); timer = setTimeout(() => blow('touch', false), TOUCH);
  });
  link?.addEventListener('focus', focus); link?.addEventListener('blur', blur);
  draw();
  img.after(svg);
  img.style.display = 'none';
  run();
  return { svg, remove };
}

// Element сам создаёт и убирает экраны, поэтому следим за страницей: логотип появился – оживляем, исчез – убираем за собой.
function sweep() {
  for (const [img, flower] of live) {
    if (still.matches || !img.isConnected || !flower.svg.isConnected) { live.delete(img); flower.remove(); }
  }
  for (const img of document.querySelectorAll(LOGO)) {
    img.alt = 'Незабудка';   // у Element здесь зашито «Element», это слышно в программах чтения с экрана
    if (!still.matches && !live.has(img)) live.set(img, enliven(img));
  }
}
const watch = new MutationObserver(() => { try { sweep(); } catch (error) { watch.disconnect(); console.warn('brand.js', error); } });
watch.observe(document.body, { childList: true, subtree: true });
still.addEventListener('change', sweep);
sweep();
})();
