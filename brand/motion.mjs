import { HERO, ICON, TAU, flower, logo, petalPaths, svg } from './flower.mjs';

// Движение цветка в Element. Формулы – из states макета. Не нашлось место или что-то сломалось – нет только украшения.

// ---- Логотип: при появлении раскрывается, под мышью, при касании и при фокусе его качает ветерок ----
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
const spring = (t) => t <= 0 ? 0 : t >= 1 ? 1 : 1 - Math.cos(t * TAU * 1.25) * (1 - t) ** 2;
// Формулы – states.type, states.call и states.msg макета: по времени в секундах – поза каждого лепестка.
const states = {
  type: (t) => (i) => { const p = ((t / 1.5 - i / 5) % 1 + 1) % 1; return { open: p < .4 ? 1 - .45 * Math.sin(p / .4 * Math.PI) : 1 }; },
  call: (t) => (i) => { const c = t % 2, k = c < 1.1 ? Math.sin(c / 1.1 * TAU * 3) * (1 - c / 1.1) : 0; return { swing: k * (i === HERO ? .3 : .13) }; },
  msg: (t) => (i) => i === HERO ? { open: spring(t / 1.1) } : {},
};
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
  if (count > before) play(node, 16, states.msg, 1.1);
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
