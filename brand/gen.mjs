// Рисует бренд «Незабудка» и готовит файлы для веб-версии. Запуск: npm ci && node brand/gen.mjs
// Исходники (*.svg) – в brand/, готовое для сервера – в brand/public/, контрольный лист – docs/images/brand-sheet.png.
// Сам цветок и его цвета – в flower.mjs, движение – в moves.mjs (формулы) и motion.mjs (чат).
import sharp from 'sharp';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { DARK, FIELD, ICON, LIGHT, PLATE, flower, icon, logo, placed, plate, svg } from './flower.mjs';

const HERE = new URL('./', import.meta.url).pathname;
const PUBLIC = `${HERE}public/`, SHEET = `${HERE}../docs/images/`;
for (const dir of [`${PUBLIC}icons`, SHEET]) mkdirSync(dir, { recursive: true });

// ---- Исходники ----
const source = {
  'mark.svg': svg(flower(180, LIGHT)),
  'mark-dark.svg': svg(flower(180, DARK)),
  'mark-icon.svg': svg(flower(ICON, DARK)),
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
const png = (text, size) => sharp(Buffer.from(text), { density: 72 * Math.max(1, size / FIELD) })
  .resize(size, size).png({ compressionLevel: 9 }).toBuffer();
// Углы внизу синие, а не прозрачные: iPhone закрасил бы прозрачное чёрным и сам скругляет иконку.
for (const size of [120, 144, 152, 180, 512, 1024]) writeFileSync(`${PUBLIC}icons/${size}.png`, await png(icon(1024, .72, 0), size));
writeFileSync(`${PUBLIC}icons/24.png`, await png(source['mark-small.svg'], 24));
writeFileSync(`${PUBLIC}icons/app-logo.png`, await png(icon(1024, .76, .22), 512));
writeFileSync(`${PUBLIC}logo.svg`, logo());
// Картинка админ-бота: Telegram берёт только JPG и обрезает по кругу, поэтому цветок мельче.
writeFileSync(`${PUBLIC}icons/bot.jpg`, await sharp(Buffer.from(icon(1024, .62, 0))).resize(640, 640).jpeg({ quality: 90, mozjpeg: true }).toBuffer());
// Скрипт движения – один файл без import: три исходника подряд, поэтому рисунок в нём тот же, что в logo.svg.
const plain = (file) => readFileSync(HERE + file, 'utf8').replace(/^import .*\n/gm, '').replace(/^export /gm, '');
writeFileSync(`${PUBLIC}brand.js`, `// Создаёт brand/gen.mjs, руками не править.\n(() => {\n${plain('flower.mjs')}\n${plain('moves.mjs')}\n${plain('motion.mjs')}})();\n`);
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
${[['light', LIGHT], ['dark', DARK]].map(([t, c]) => `[class*="cpd-theme-${t}"] {
  --brand-blue: ${c.blue};
  --brand-pink: ${c.pink};
  --brand-eye: ${c.eye};
}`).join('\n')}
/* Маленькие цветки в чате: не ловят мышь и не меняют высоту строк. */
.brand-bud {
  flex: none;
  overflow: visible;
  pointer-events: none;
}
.mx_WhoIsTypingTile_label {
  flex: 0 1 auto;
  color: var(--cpd-color-text-secondary);
}
.mx_WhoIsTypingTile .brand-bud {
  margin-inline-start: 6px;
}
.mx_IncomingCallToast_title:has(> .brand-bud) {
  grid-template-columns: auto auto 1fr auto;
}
/* Подсказка в тёмной теме светлая, а вторую строку в ней Element красит как на тёмном. */
.cpd-theme-dark [class*="_tooltip_"] .cpd-theme-dark {
  color: ${scales.dark.gray.split(' ')[5]};
}
/* Живой цветок встаёт на место картинки, размеры те же. */
.brand-flower {
  display: block;
  width: 100%;
  height: auto;
  max-width: 106px;
}
.mx_HomePage_default .brand-flower {
  width: 48px;
  margin: 0 auto;
}
/* Вход и регистрация: сервер один, выбирать нечего. Ошибки сервера Element пишет отдельно, выше этого блока. */
.mx_AuthBody .mx_ServerPicker {
  display: none;
}
/* Ссылка-приглашение matrix.to: на закрытом сервере по ней не войти. Зовут через админ-бота, своих находят по имени. */
.mx_InviteDialog_footer:has(> .mx_CopyableText),
.mx_InviteDialog_section_hidden_suggestions_disclaimer,
.mx_SpotlightDialog_hiddenResults:has(.mx_SpotlightDialog_inviteLink) {
  display: none;
}
/* Плитки домашней страницы у Element всегда с белым текстом, а главный цвет тёмной темы светлый. */
.mx_HomePage_default_buttons .mx_AccessibleButton,
.mx_HomePage_default_buttons .mx_AccessibleButton svg {
  color: var(--cpd-color-text-on-solid-primary);
}
/* На телефоне Element прячет колонку с логотипом: ставим её над полями, без выбора языка. */
@media only screen and (max-width: 480px) {
  .mx_AuthPage_modal {
    border-radius: 4px;
  }
  .mx_AuthPage_modalContent {
    flex-direction: column;
    background-color: var(--cpd-color-bg-canvas-default);
  }
  .mx_AuthHeader {
    display: block;
    width: auto;
    padding: 24px 10px 0;
  }
  .mx_AuthHeader .mx_AuthBody_language {
    display: none;
  }
  .mx_AuthHeaderLogo {
    display: block;
    width: 88px;
    margin: 0 auto;
    padding: 0;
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
  for (const round of [.5, .22]) { out.push(`<g transform="translate(${x} ${y + 60})">${plate(120, round)}${placed(flower(ICON, DARK), 19, 19, 82)}</g>`); x += 160; }
  out.push(placed(flower(48, null, mono), x, y + 96, 48), placed(flower(48, null, mono), x + 80, y + 108, 24));
  return out.join('\n');
};
await sharp(Buffer.from(svg(row(0, '#FFFFFF', flower(24, LIGHT), LIGHT, '#000') + row(240, '#1D1C1B', flower(24, DARK), DARK, '#fff'), 1000, 480)))
  .png({ compressionLevel: 9 }).toFile(`${SHEET}brand-sheet.png`);
console.log('Готово');
