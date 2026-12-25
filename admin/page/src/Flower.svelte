<script>
  // Живой цветок. Рисунок – brand/flower.mjs, движения – brand/moves.mjs, те же, что в чате.
  import { onMount } from 'svelte';
  import { FIELD, flower, petalPaths } from '../../../brand/flower.mjs';
  import { FADE, NEWS, OPENING, TOUCH, opening, states, sway } from '../../../brand/moves.mjs';
  import { TIMES, damped, still } from './garden.js';
  import { mood } from './mood.svelte.js';

  const SIZE = 96, LIVE = { blue: 'var(--blue)', pink: 'var(--pink)', eye: 'var(--eye)' };
  // Что делает цветок в каждом настроении и сколько секунд. Без срока – пока не скажут другое.
  const poses = {
    rest: { pose: () => () => ({}), length: 0 },
    wait: { pose: states.type },
    news: { pose: states.msg, length: NEWS },
    shake: { pose: (t) => () => ({ swing: .02 * damped(Math.min(1, t / TIMES.shake.seconds)) }), length: TIMES.shake.seconds },
  };
  let svg, change = () => {}, blow = () => {};

  onMount(() => {
    const paths = [...svg.querySelectorAll('path')], start = performance.now();
    let frame = 0, last = start, now = 0, strength = 0, blowing = false, timer = 0;
    let current = poses[mood.name], since = 0, from = null, shown = [];

    function draw() {
      const t = now - since, mix = from ? TIMES.hover.ease(Math.min(1, t / TIMES.hover.seconds)) : 1;
      shown = [0, 1, 2, 3, 4].map((i) => {
        const { open = 1, swing = 0 } = current.pose(t)(i), old = from?.[i] ?? { open, swing };   // с текущего кадра, И-6 сада
        return { open: old.open + (open - old.open) * mix, swing: old.swing + (swing - old.swing) * mix };
      });
      const d = shown.flatMap(({ open, swing }, i) =>
        petalPaths(SIZE, i, { open: open * opening(now, i), swing: swing + sway(now, i, strength) }));
      paths.forEach((path, k) => path.setAttribute('d', d[k]));
    }
    function tick(stamp) {
      const step = Math.min((stamp - last) / 1000, .05);   // после свёрнутого окна – без скачка
      last = stamp; now += step;
      strength = Math.max(0, Math.min(1, strength + (blowing ? step : -step) / FADE));
      draw();
      const over = current.length !== undefined && now - since >= Math.max(current.length, from ? TIMES.hover.seconds : 0);
      if (!over || now < OPENING || strength > 0 || blowing) run(); else { frame = 0; svg.removeAttribute('data-moving'); }
    }
    const run = () => { frame = requestAnimationFrame(tick); svg.setAttribute('data-moving', ''); };
    const wake = () => { if (!frame) { last = performance.now(); run(); } };

    change = (name) => { if (still.matches) return; from = shown.length ? shown : null; current = poses[name]; since = now; wake(); };
    blow = (event, on) => {
      if (still.matches) return;
      clearTimeout(timer);
      blowing = on;
      if (on) wake();
      if (on && event.pointerType !== 'mouse') timer = setTimeout(() => { blowing = false; }, TOUCH);
    };
    if (!still.matches) { draw(); run(); }
    const quiet = () => {   // анимацию выключили на ходу: сразу спокойный цветок
      if (!still.matches) return;
      cancelAnimationFrame(frame); frame = 0; from = null; strength = 0; blowing = false; now = OPENING; current = poses.rest;
      draw(); svg.removeAttribute('data-moving');
    };
    still.addEventListener('change', quiet);
    return () => { cancelAnimationFrame(frame); clearTimeout(timer); still.removeEventListener('change', quiet); };
  });
  $effect(() => { mood.count; change(mood.name); });
</script>

<svg bind:this={svg} viewBox="0 0 {FIELD} {FIELD}" width={SIZE} height={SIZE} aria-hidden="true" data-mood={mood.name}
  onpointerenter={(e) => e.pointerType === 'mouse' && blow(e, true)} onpointerleave={(e) => e.pointerType === 'mouse' && blow(e, false)}
  onpointerdown={(e) => e.pointerType !== 'mouse' && blow(e, true)}>
  {@html flower(SIZE, LIVE)}
</svg>
