// Рисует картинки приложения и перекрашивает палитру Element X. Запускает apply.sh:
//   node android/gen.mjs <исходники Element X>      – разложить по исходникам
//   node android/gen.mjs --sheet <файл.png>         – контрольный лист, чтобы посмотреть глазами
// Цветок – brand/flower.mjs, цвета – готовый brand/public/brand.css: второй копии цветов здесь нет.
import sharp from 'sharp';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DARK, FIELD, ICON, LIGHT, PLATE, flower, icon, placed, plate, svg } from '../brand/flower.mjs';

const BRAND = fileURLToPath(new URL('../brand/public/', import.meta.url));
const DENSITY = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
const SAFE = 66 / 108;   // круг, который телефон не обрежет: 66 из 108 dp
const fail = (text) => { console.error(`gen.mjs: ${text}`); process.exit(1); };

// ---- Рисунки ----
const layer = (body, share) => svg(placed(body, FIELD * (1 - share) / 2, FIELD * (1 - share) / 2, FIELD * share));
const foreground = layer(flower(ICON, DARK), SAFE);
const monochrome = layer(flower(48, null, '#000'), SAFE);
const paths = (text) => [...text.matchAll(/ d="([^"]+)"/g)].map((m) => m[1]);
const raster = (text, size) => sharp(Buffer.from(text), { density: 72 * Math.max(1, size / FIELD) }).resize(size, size);
const webp = (text, size) => raster(text, size).webp({ lossless: true }).toBuffer();
const png = (text, size) => raster(text, size).png({ compressionLevel: 9 }).toBuffer();
const vector = (dp, side, body) => `<!-- Создаёт android/gen.mjs. -->
<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="${dp}dp" android:height="${dp}dp"
    android:viewportWidth="${side}" android:viewportHeight="${side}">
${body}
</vector>
`;
const fill = (color, d) => `    <path android:fillColor="${color}" android:pathData="${d}" />`;
// Полутонов в значке уведомления нет, поэтому рисунок средний: лучи крупные, просветы целые.
const notification = vector(24, FIELD, paths(flower(48, null, '#000')).map((d) => fill('#FFFFFF', d)).join('\n'));
const background = vector(108, 108, fill(PLATE, 'M0,0h108v108h-108z'));
// Экран входа: цветок и имя шрифтом Onest.
async function onboarding(colors) {
  const name = await sharp({ text: {
    text: `<span foreground="${colors.ink}">Незабудка</span>`, font: 'Onest SemiBold', fontfile: `${BRAND}fonts/Onest.ttf`, rgba: true, dpi: 480,
  } }).png().toBuffer({ resolveWithObject: true });
  const width = 780, mark = 600, height = mark + 60 + name.info.height;
  if (name.info.width > width) fail(`имя шире картинки: ${name.info.width}`);
  return sharp({ create: { width, height, channels: 4, background: '#0000' } }).composite([
    { input: await png(svg(flower(180, colors)), mark), left: (width - mark) / 2, top: 0 },
    { input: name.data, left: Math.round((width - name.info.width) / 2), top: mark + 60 },
  ]).png({ compressionLevel: 9 }).toBuffer();
}

if (process.argv[2] === '--sheet') {
  if (!process.argv[3]) fail('куда записать лист?');
  await sheet(process.argv[3]);
} else {
  if (!process.argv[2]) fail('нужен каталог исходников Element X');
  await install(process.argv[2].replace(/\/*$/, '/'));
}

async function install(src) {
  const RES = 'app/src/main/res/', ICONS = 'appicon/element/src/main/res/', DESIGN = 'libraries/designsystem/src/main/res/';
  // Картинка приложения сильнее одноимённой картинки модуля. Но если Element свою переименует, наша молча
  // перестанет действовать, поэтому каждая обязана иметь пару в исходниках.
  const put = (name, data, original) => {
    if (original && !existsSync(src + original + name)) fail(`в исходниках больше нет ${original}${name}: картинку переименовали или убрали`);
    if (existsSync(src + RES + name)) fail(`в исходниках появился свой ${RES}${name}`);
    mkdirSync(dirname(src + RES + name), { recursive: true });
    writeFileSync(src + RES + name, data);
  };
  for (const [density, k] of Object.entries(DENSITY)) {
    const dir = `mipmap-${density}/`;
    put(`${dir}ic_launcher_foreground.webp`, await webp(foreground, 108 * k), ICONS);
    put(`${dir}ic_launcher_monochrome.webp`, await webp(monochrome, 108 * k), ICONS);
    put(`${dir}ic_launcher.webp`, await webp(icon(FIELD, .72, .2), 48 * k), ICONS);
    put(`${dir}ic_launcher_round.webp`, await webp(icon(FIELD, .66, .5), 48 * k), ICONS);
  }
  put('drawable/ic_launcher_background.xml', background, 'appicon/element/src/release/res/');
  put('drawable/ic_notification.xml', notification, DESIGN);
  for (const [dir, colors] of [['drawable-xxhdpi/', LIGHT], ['drawable-night-xxhdpi/', DARK]]) {
    put(`${dir}element_logo.png`, await png(layer(flower(180, colors), .96), 330), DESIGN);
    put(`${dir}onboarding_logo.png`, await onboarding(colors));
  }
  if (!readFileSync(`${src}features/login/impl/src/main/res/raw/keep.xml`, 'utf8').includes('@drawable/onboarding_logo')) {
    fail('Element X больше не ждёт картинку onboarding_logo');
  }
  recolor(src);
}

// Палитра Element – файлы, созданные машиной: «имя = Color(0x…)». Меняем в них серую и зелёную шкалы на наши,
// и новые цвета получает всё приложение сразу. Так же сделано в веб-версии.
function recolor(src) {
  const css = readFileSync(`${BRAND}brand.css`, 'utf8');
  const tokens = `${src}libraries/compound/src/main/kotlin/io/element/android/compound/tokens/generated/`;
  for (const theme of ['Light', 'Dark']) {
    const block = css.match(new RegExp(`cpd-theme-${theme.toLowerCase()} \\{([^}]+)\\}`))?.[1] ?? fail(`в brand.css нет темы ${theme}`);
    const values = [...block.matchAll(/--cpd-color-([a-z0-9-]+): ([^;]+);/g)];
    const camel = (name) => name.replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase());
    const replace = (file, pairs) => {
      let text = readFileSync(tokens + file, 'utf8');
      for (const [pattern, value] of pairs) {
        if (text.match(new RegExp(pattern, 'g'))?.length !== 1) fail(`${file}: место «${pattern}» изменилось`);
        text = text.replace(new RegExp(pattern), (_, start) => start + value);
      }
      writeFileSync(tokens + file, text);
    };
    const plain = values.filter(([, , v]) => v.startsWith('#')), links = values.filter(([, , v]) => v.startsWith('var('));
    if (plain.length !== 43 || links.length !== 3) fail(`brand.css: в теме ${theme} ${plain.length} цветов и ${links.length} ссылок, ждали 43 и 3`);
    replace(`internal/${theme}ColorTokens.kt`, plain.map(([, name, v]) =>
      [`(val color${camel(`-${name}`)} = )Color\\(0x[0-9a-f]{8}\\)`, `Color(0xff${v.slice(1).toLowerCase()})`]));
    replace(`SemanticColors${theme}.kt`, links.map(([, name, v]) =>
      [`(\\b${camel(name)} = )${theme}ColorTokens\\.color\\w+`, `${theme}ColorTokens.color${camel(`-${v.match(/--cpd-color-([a-z0-9-]+)/)[1]}`)}`]));
  }
}

// ---- Контрольный лист: маски телефонов, один цвет, строка состояния, вход ----
async function sheet(file) {
  const uri = async (data) => `data:image/png;base64,${(await sharp(data).png().toBuffer()).toString('base64')}`;
  const fg = await uri(await webp(foreground, 432)), mono = await uri(await webp(monochrome, 432));
  const light = await onboarding(LIGHT), dark = await onboarding(DARK);
  const shot = async (data, x) => { const m = await sharp(data).metadata(); return `<image href="${await uri(data)}" x="${x}" y="330" width="260" height="${260 * m.height / m.width}"/>`; };
  // Маска показывает середину 72 из 108 dp.
  const app = (x, side, round, image, bg) => {
    const full = side * 108 / 72, shift = (full - side) / 2, id = `m${x}`;
    return `<clipPath id="${id}"><rect x="${x}" y="40" width="${side}" height="${side}" rx="${side * round}"/></clipPath>
<g clip-path="url(#${id})"><rect x="${x}" y="40" width="${side}" height="${side}" fill="${bg}"/><image href="${image}" x="${x - shift}" y="${40 - shift}" width="${full}" height="${full}"/></g>`;
  };
  const glyph = (x, y, size, color) => `<g transform="translate(${x} ${y}) scale(${size / FIELD})">${paths(notification.replace(/android:pathData/g, ' d')).map((d) => `<path fill="${color}" d="${d}"/>`).join('')}</g>`;
  const old = async (x, share, round) => `<image href="${await uri(await webp(icon(FIELD, share, round), 192))}" x="${x}" y="52" width="96" height="96"/>`;
  await sharp(Buffer.from(svg(`<rect width="1000" height="700" fill="#E9E6E1"/>
${app(40, 160, .5, fg, PLATE)}${app(230, 160, .28, fg, PLATE)}${app(420, 48, .5, fg, PLATE)}${app(500, 160, .5, mono, '#C9D8F5')}
${await old(690, .72, .2)}${await old(800, .66, .5)}
<rect x="40" y="230" width="430" height="60" fill="#111"/>${glyph(60, 248, 24, '#fff')}${glyph(110, 236, 48, '#fff')}
<rect x="500" y="230" width="430" height="60" fill="#fff"/>${glyph(520, 248, 24, '#2F6FD0')}${glyph(570, 236, 48, '#2F6FD0')}
<rect x="40" y="310" width="430" height="370" fill="${LIGHT.bg}"/><rect x="500" y="310" width="430" height="370" fill="${DARK.bg}"/>
${await shot(light, 125)}${await shot(dark, 585)}`, 1000, 700))).png({ compressionLevel: 9 }).toFile(file);
}
