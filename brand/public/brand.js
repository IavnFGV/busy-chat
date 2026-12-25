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


// Движения Незабудки: формулы и времена, без страницы и без кадров. Берут их motion.mjs (чат) и admin/page (страничка
// админ-бота). Формулы – из states макета docs/mockups/nezabudka.html, время в секундах, i – номер лепестка.
const ease = (t) => t < 0 ? 0 : t > 1 ? 1 : 1 - (1 - t) ** 3;
const smooth = (t) => t * t * (3 - 2 * t);
const spring = (t) => t <= 0 ? 0 : t >= 1 ? 1 : 1 - Math.cos(t * TAU * 1.25) * (1 - t) ** 2;

// Раскрывается по кругу, розовый последним. Ветер: FADE – за сколько набирает силу и стихает, TOUCH – сколько дует от касания.
const OPENING = 4 * .14 + .7, FADE = .6, TOUCH = 1500, NEWS = 1.1;
const opening = (t, i) => ease((t - (i - HERO + 4) % 5 * .14) / .7);
const sway = (t, i, strength) => .05 * smooth(strength) * Math.sin(t * 2.4 + i * .5);
const states = {
  type: (t) => (i) => { const p = ((t / 1.5 - i / 5) % 1 + 1) % 1; return { open: p < .4 ? 1 - .45 * Math.sin(p / .4 * Math.PI) : 1 }; },
  call: (t) => (i) => { const c = t % 2, k = c < 1.1 ? Math.sin(c / 1.1 * TAU * 3) * (1 - c / 1.1) : 0; return { swing: k * (i === HERO ? .3 : .13) }; },
  msg: (t) => (i) => i === HERO ? { open: spring(t / NEWS) } : {},
};


// Движение цветка в Element. Формулы – в moves.mjs. Не нашлось место или что-то сломалось – нет только украшения.

// ---- Логотип: при появлении раскрывается, под мышью, при касании и при фокусе его качает ветерок ----
const LOGO = 'img[src$="/brand/logo.svg"]';
const still = matchMedia('(prefers-reduced-motion: reduce)');
const live = new Map();   // картинка Element → её живой цветок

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
      open: opening(opened, i),
      swing: sway(time, i, wind),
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
    } catch { remove(); }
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

// ---- Маленькие цветки в чате ----
const LIVE = { blue: 'var(--brand-blue)', pink: 'var(--brand-pink)', eye: 'var(--brand-eye)' };   // цвета темы – в brand.css

function bud(size) {
  const holder = document.createElement('div');
  holder.innerHTML = svg(flower(size, LIVE));
  const node = holder.firstElementChild;
  node.setAttribute('class', 'brand-bud');
  node.setAttribute('aria-hidden', 'true');
  node.setAttribute('width', size);
  node.setAttribute('height', size);
  return node;
}
// Крутит кадры, пока цветок на странице: Element убрал надпись – остановились и мы. В скрытой вкладке браузер кадров не даёт.
function play(node, size, state, length = Infinity) {
  if (still.matches) return;
  const paths = [...node.querySelectorAll('path')], run = node.run = {}, start = performance.now();
  const draw = (pose) => {
    const d = [0, 1, 2, 3, 4].flatMap((i) => petalPaths(size, i, pose(i)));
    paths.forEach((path, k) => path.setAttribute('d', d[k]));
  };
  const tick = (now) => {
    if (!node.isConnected || node.run !== run) return;
    const t = Math.max(0, now - start) / 1000, end = t >= length || still.matches;
    draw(end ? () => ({}) : state(t));
    if (end) node.removeAttribute('data-moving'); else requestAnimationFrame(tick);
  };
  node.setAttribute('data-moving', '');
  draw(state(0));
  requestAnimationFrame(tick);
}

const ITEM = '.mx_RoomListItemView', COUNT = '[data-testid="notification-decoration"]';
const known = new WeakMap();   // строка списка чатов → сколько в ней было непрочитанных
// Раскрываем лепесток, только когда число выросло на глазах. Строка появилась уже с числом (прокрутка) – цветок сразу раскрыт.
function unread(item) {
  const slot = item.querySelector(COUNT), count = parseInt(slot?.textContent, 10) || 0, before = known.get(item);
  known.set(item, count);
  let node = item.querySelector('.brand-bud');
  if (!count) return node?.remove();
  if (!node) slot.prepend(node = bud(16));
  if (count > before) play(node, 16, states.msg, NEWS);
}

// ---- Где что оживлять ----
const places = {
  [LOGO]: enlivenLogo,
  '.mx_WhoIsTypingTile': (tile) => { const node = bud(20); tile.append(node); play(node, 20, states.type); },
  '.mx_IncomingCallToast_title': (title) => { const node = bud(32); title.prepend(node); play(node, 32, states.call); },
  [ITEM]: unread,
};
const anywhere = Object.keys(places).join();
const safely = (work, ...args) => { try { work(...args); } catch (error) { console.warn('brand.js', error); } };   // чат важнее украшений

function enlivenLogo(img) {
  img.alt = 'Незабудка';   // у Element здесь зашито «Element», это слышно в программах чтения с экрана
  if (!still.matches && !live.has(img)) live.set(img, enliven(img));
}
function scan(root) {
  for (const node of [...(root.matches(anywhere) ? [root] : []), ...root.querySelectorAll(anywhere)]) {
    for (const place in places) if (node.matches(place)) safely(places[place], node);
  }
}
function sweep() {
  for (const [img, logo] of live) {
    if (still.matches || !img.isConnected || !logo.svg.isConnected) { live.delete(img); logo.remove(); }
  }
}
// Element сам создаёт и убирает экраны, поэтому следим за страницей. Смотрим только то, что изменилось, а не весь документ.
new MutationObserver((changes) => {
  safely(sweep);
  const items = new Set();
  for (const { target, addedNodes } of changes) {
    for (const node of addedNodes) if (node.nodeType === 1 && node.isConnected) scan(node);
    const item = (target.nodeType === 1 ? target : target.parentElement)?.closest(ITEM);
    if (item) items.add(item);
  }
  for (const item of items) safely(unread, item);
}).observe(document.body, { childList: true, characterData: true, subtree: true });
still.addEventListener('change', () => { safely(sweep); scan(document.body); });
scan(document.body);
})();
