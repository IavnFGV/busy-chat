import { HERO, ICON, TAU, logo, petalPaths } from './flower.mjs';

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
