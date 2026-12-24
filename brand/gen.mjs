// Рисует бренд «Незабудка» и готовит файлы для веб-версии. Запуск: npm ci && node brand/gen.mjs
// Исходники (*.svg) – в brand/, готовое для сервера – в brand/public/, контрольный лист – docs/images/brand-sheet.png.
// Геометрия и цвета перенесены из docs/mockups/nezabudka.html, вид «Линии», тон «Один цвет»: правится сначала макет.
import sharp from 'sharp';
import { mkdirSync, writeFileSync } from 'node:fs';

const HERE = new URL('./', import.meta.url).pathname;
const PUBLIC = `${HERE}public/`, SHEET = `${HERE}../docs/images/`;
for (const dir of [`${PUBLIC}icons`, SHEET]) mkdirSync(dir, { recursive: true });

const LIGHT = { bg: '#FBFAF8', ink: '#171513', muted: '#635D57', blue: '#2F6FD0', pink: '#D6478A', eye: '#DD9A12' };
const DARK = { bg: '#1D1C1B', ink: '#F6F3EF', muted: '#B3ABA3', blue: '#8FBFFF', pink: '#FF9CC8', eye: '#FFD25E' };
const PLATE = '#1F3F86';   // подложка иконки, «Синяя» из макета

// ---- Цветок ----
const HERO = 1, TAU = Math.PI * 2, FIELD = 1024, K = FIELD / 200;   // макет рисует в поле 200
const P = (r, a) => [100 + Math.sin(a) * r, 100 - Math.cos(a) * r];
const n2 = (x) => (x * K).toFixed(2);
const xy = (p) => p.map(n2).join(' ');
const shape = (size) => size <= 16 ? { w: 12, r0: 30, r1: 92, eye: 12 } : size <= 28 ? { w: 9, r0: 28, r1: 94, eye: 10 }
  : size <= 70 ? { w: 5, r0: 26, r1: 96, eye: 9 } : size <= 130 ? { w: 3, r0: 25, r1: 97, eye: 8 } : { w: 2.4, r0: 24, r1: 98, eye: 8 };
const raysFor = (size) => size <= 28 ? 0 : size <= 48 ? 5 : size <= 70 ? 7 : size <= 130 ? 9 : 11;

function ray(a, s, k, n) {   // клин: у середины тоньше, к краю толще
  const R = s.r1, t = k / (n - 1) * 2 - 1, r0 = s.r0 + 4;
  const end = R - (R - r0) * .2 * Math.abs(t) ** 2.6, from = r0 + (k % 2 ? (R - r0) * .2 : 0);
  const wide = (r) => { const u = (r - r0) / (R - r0); return (1 - u) ** 2 * .24 + 2 * u * (1 - u) * .64 + u * u * .42; };
  const left = [], right = [];
  let h = 0;
  for (let j = 0; j <= 10; j++) {
    const r = from + (end - from) * j / 10, w = wide(r), d = w / (n - 1) * .56;
    left.push(xy(P(r, a + t * w - d))); right.unshift(xy(P(r, a + t * w + d))); h = r * d;
  }
  return `M${left.join('L')}A${n2(h)} ${n2(h)} 0 0 1 ${right.join('L')}Z`;
}
function petal(a, s) {
  const R = s.r1, q = (r, t) => xy(P(r, a + t));
  return `M${q(s.r0, 0)}C${q(s.r0 + 12, -.62)} ${q(R * .72, -.66)} ${q(R * .86, -.4)}C${q(R * .99, -.24)} ${q(R, -.12)} ${q(R, 0)}`
    + `C${q(R, .12)} ${q(R * .99, .24)} ${q(R * .86, .4)}C${q(R * .72, .66)} ${q(s.r0 + 12, .62)} ${q(s.r0, 0)}Z`;
}
// size – для какой величины рисунок: чем мельче, тем меньше деталей. mono – один цвет, без глазка.
function flower(size, colors, mono) {
  const s = shape(size), n = raysFor(size), out = [];
  for (let i = 0; i < 5; i++) {
    const a = i * TAU / 5, color = mono ?? (i === HERO ? colors.pink : colors.blue);
    if (n) for (let k = 0; k < n; k++) out.push(`<path fill="${color}" d="${ray(a, s, k, n)}"/>`);
    else out.push(`<path fill="${color}" fill-opacity=".2" stroke="${color}" stroke-width="${n2(s.w)}" stroke-linejoin="round" d="${petal(a, s)}"/>`);
  }
  if (!mono) out.push(`<circle cx="${FIELD / 2}" cy="${FIELD / 2}" r="${n2(s.eye)}" fill="${colors.eye}"/>`);
  return out.join('\n');
}
const svg = (body, w = FIELD, h = w) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">\n${body}\n</svg>\n`;
const placed = (body, x, y, side, extra = '') =>
  `<g transform="translate(${x} ${y}) scale(${side / FIELD})"${extra}>\n${body}\n</g>`;

// ---- Исходники ----
const source = {
  'mark.svg': svg(flower(180, LIGHT)),
  'mark-dark.svg': svg(flower(180, DARK)),
  'mark-icon.svg': svg(flower(66, DARK)),     // для подложки: лучей меньше, иконку видят мелкой
  'mark-small.svg': svg(flower(24, LIGHT)),
  'mark-small-dark.svg': svg(flower(24, DARK)),
  'mono.svg': svg(flower(48, null, '#000')),
  // Фон входа: ровный синий и два больших бледных цветка за карточкой. На нём белая нижняя строка.
  'background.svg': svg(`<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#274B9A"/><stop offset="1" stop-color="#18326E"/></linearGradient></defs>
<rect width="1920" height="1200" fill="url(#g)"/>
${placed(flower(180, null, '#8FBFFF'), 90, -260, 1120, ' opacity=".10"')}
${placed(flower(180, null, '#8FBFFF'), 1010, 420, 900, ' opacity=".08"')}`, 1920, 1200),
};
for (const [name, text] of Object.entries(source)) writeFileSync(HERE + name, text);

// ---- Картинки для сервера ----
const plate = (size, round) => `<rect width="${size}" height="${size}" rx="${size * round}" fill="${PLATE}"/>`;
const icon = (size, share, round) => svg(plate(size, round) + '\n'
  + placed(flower(66, DARK), size * (1 - share) / 2, size * (1 - share) / 2, size * share), size);
const png = (text, size) => sharp(Buffer.from(text), { density: 72 * Math.max(1, size / FIELD) })
  .resize(size, size).png({ compressionLevel: 9 }).toBuffer();
// Углы внизу синие, а не прозрачные: iPhone закрасил бы прозрачное чёрным и сам скругляет иконку.
for (const size of [120, 144, 152, 180, 512, 1024]) writeFileSync(`${PUBLIC}icons/${size}.png`, await png(icon(1024, .72, 0), size));
writeFileSync(`${PUBLIC}icons/24.png`, await png(source['mark-small.svg'], 24));
writeFileSync(`${PUBLIC}icons/app-logo.png`, await png(icon(1024, .76, .22), 512));
writeFileSync(`${PUBLIC}logo.svg`, icon(1024, .76, .22));   // с подложкой: виден и на светлом, и на тёмном
writeFileSync(`${PUBLIC}background.jpg`, await sharp(Buffer.from(source['background.svg'])).jpeg({ quality: 86, mozjpeg: true }).toBuffer());
writeFileSync(`${PUBLIC}manifest.json`, JSON.stringify({
  name: 'Незабудка', short_name: 'Незабудка', description: 'Семейный чат', lang: 'ru', display: 'standalone',
  start_url: '/index.html', scope: '/', theme_color: PLATE, background_color: LIGHT.bg,
  icons: [144, 512, 1024].flatMap((s) => ['any', 'maskable'].map((purpose) =>
    ({ src: `/vector-icons/${s}.png`, sizes: `${s}x${s}`, type: 'image/png', purpose }))),
}, null, 2) + '\n');

// ---- Цвета Element ----
// Element красит себя шкалами Compound: серая – фон и текст, зелёная – главный цвет. Ступени 100…1400.
const STEPS = [100, 200, 300, 400, 500, 600, 700, 800, 900, 1000, 1100, 1200, 1300, 1400];
const scales = {
  light: { colors: LIGHT,
    gray: '#FDFCFB #F8F6F4 #F3F1EE #E8E4DF #D8D2CC #C9C2BB #B3ABA3 #8C847C #635D57 #59534E #4C4742 #3C3834 #2A2724 #171513',
    blue: '#F9FBFF #F3F8FF #E3EDFB #D0E1F8 #B2CDF3 #98BCEE #73A3E6 #4A85DA #2A66C2 #2459AB #1F4F9A #1F3F86 #142D66 #0B1B45' },
  dark: { colors: DARK,
    gray: '#1A1918 #211F1E #2A2827 #353230 #423E3B #4D4945 #5F5954 #857D76 #B3ABA3 #BFB8B1 #CBC5BF #DAD5D0 #E9E5E1 #F6F3EF',
    blue: '#1C2430 #1F2A3A #243247 #2B3C55 #2F486B #375783 #456DA3 #6A9BDD #8FBFFF #9CC6FF #AACEFF #C0DAFF #DAE9FF #ECF4FF' },
};
function tokens({ colors, gray, blue }) {
  const out = { 'theme-bg': colors.bg };
  gray.split(' ').forEach((c, i) => { out[`gray-${STEPS[i]}`] = c; });
  blue.split(' ').forEach((c, i) => { out[`green-${STEPS[i]}`] = out[`alpha-green-${STEPS[i]}`] = c; });
  // Главная кнопка у Element чёрная, у нас синяя.
  for (const [state, step] of [['rest', 900], ['hovered', 1000], ['pressed', 1100]]) out[`bg-action-primary-${state}`] = `var(--cpd-color-green-${step})`;
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [`--cpd-color-${k}`, v]));
}
const FONT = { 'font-family': 'Onest', 'font-weight': '100 900', 'font-display': 'swap' };
const FAMILY = 'Onest, "Twemoji", "Apple Color Emoji", "Segoe UI Emoji", Arial, Helvetica, sans-serif, "Noto Color Emoji"';
const rules = (o) => Object.entries(o).map(([k, v]) => `  ${k}: ${v};`).join('\n');
// Когда тему выбирает система, Element берёт только свои light и dark. Поэтому красим и их.
writeFileSync(`${PUBLIC}brand.css`, `/* Создаёт brand/gen.mjs, руками не править. */
@font-face {
${rules(FONT)}
  src: url("/brand/fonts/Onest.ttf") format("truetype");
}
/* Класс повторён, чтобы перевесить такое же правило Element. */
${['light', 'dark'].map((t) => `.cpd-theme-${t}${`.cpd-theme-${t}`.repeat(2)} {
  --cpd-font-family-sans: ${FAMILY};
${rules(tokens(scales[t]))}
}`).join('\n')}
/* Подсказка в тёмной теме светлая, а вторую строку в ней Element красит как на тёмном. */
.cpd-theme-dark [class*="_tooltip_"] .cpd-theme-dark {
  color: ${scales.dark.gray.split(' ')[5]};
}
/* На телефоне Element прячет колонку с логотипом. */
@media only screen and (max-width: 480px) {
  .mx_AuthBody::before {
    content: "";
    flex: none;
    display: block;
    width: 88px;
    height: 88px;
    margin: 14px auto 8px;
    background: url("/brand/logo.svg") center / contain no-repeat;
  }
  .mx_AuthFooter a {
    display: block;
    margin: 4px 22px;
  }
}
`);
// Те же цвета отдельными темами в настройках; prepare.py вставляет их в config.json.
const theme = (name, t) => {
  const { colors: c, gray, blue } = scales[t], g = (s) => gray.split(' ')[STEPS.indexOf(s)], b = (s) => blue.split(' ')[STEPS.indexOf(s)];
  return { name, is_dark: t === 'dark', fonts: { general: FAMILY }, colors: {
    'accent-color': b(900), 'primary-color': b(900), 'warning-color': t === 'dark' ? '#FF8A80' : '#C62828', 'alert': t === 'dark' ? '#FF8A80' : '#C62828',
    'sidebar-color': g(300), 'roomlist-background-color': c.bg, 'roomlist-text-color': c.ink, 'roomlist-text-secondary-color': c.muted,
    'roomlist-highlights-color': g(400), 'roomlist-separator-color': g(400), 'timeline-background-color': c.bg, 'timeline-text-color': c.ink,
    'timeline-text-secondary-color': c.muted, 'timeline-highlights-color': g(300), 'secondary-content': c.muted, 'tertiary-content': c.muted,
    'quaternary-content': g(800), 'quinary-content': g(500), 'system': g(300), 'panels': g(300), 'menu-selected-color': g(400), 'focus-bg-color': g(400),
    'reaction-row-button-selected-bg-color': b(300), 'eventbubble-self-bg': b(300), 'eventbubble-others-bg': g(300), 'eventbubble-bg-hover': g(200),
  } };
};
writeFileSync(`${PUBLIC}themes.json`, JSON.stringify([theme('Незабудка', 'light'), theme('Незабудка тёмная', 'dark')], null, 2) + '\n');

// ---- Контрольный лист: 16, 24, 48, 180 на белом и на тёмном; иконка в круге и в скруглённом квадрате; один цвет ----
const row = (y, bg, small, mark, mono) => {
  let x = 40;
  const out = [`<rect y="${y}" width="1000" height="240" fill="${bg}"/>`];
  for (const [size, body] of [[16, small], [24, small], [48, flower(48, mark)], [180, flower(180, mark)]]) {
    out.push(placed(body, x, y + 120 - size / 2, size)); x += size + 40;
  }
  for (const round of [.5, .22]) { out.push(`<g transform="translate(${x} ${y + 60})">${plate(120, round)}${placed(flower(66, DARK), 19, 19, 82)}</g>`); x += 160; }
  out.push(placed(flower(48, null, mono), x, y + 96, 48), placed(flower(48, null, mono), x + 80, y + 108, 24));
  return out.join('\n');
};
await sharp(Buffer.from(svg(row(0, '#FFFFFF', flower(24, LIGHT), LIGHT, '#000') + row(240, '#1D1C1B', flower(24, DARK), DARK, '#fff'), 1000, 480)))
  .png({ compressionLevel: 9 }).toFile(`${SHEET}brand-sheet.png`);
console.log('Готово');
