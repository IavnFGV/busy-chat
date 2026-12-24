// Бренд «Незабудка» поверх Element Web: файлы, имя, шрифт, контраст, светлая и тёмная тема, телефон.
// Снимки – в tests/results/brand-*.png. Люди на них выдуманные.
import { execFileSync } from 'node:child_process';
import { chromium, devices, request } from 'playwright';
import { mkdirSync } from 'node:fs';

const BASE = 'https://chat.test:8443', SHOTS = 'tests/results', HONEST = 'Основано на открытом коде Element. С компанией Element не связано';
mkdirSync(SHOTS, { recursive: true });
const tag = Date.now().toString(36), USER = `anna-${tag}`, OTHER = `boris-${tag}`;
const check = (ok, text) => { if (!ok) throw new Error(text); };
const api = await request.newContext({ baseURL: 'https://127.0.0.1:8443', ignoreHTTPSErrors: true });
const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP chat.test 127.0.0.1', '--ignore-certificate-errors'] });
const pages = [];

async function files() {
  const get = async (path, type) => {
    const r = await api.get(path);
    check(r.ok(), `${path}: ${r.status()}`);
    check(r.headers()['content-type'].startsWith(type), `${path}: тип ${r.headers()['content-type']}`);
    return r;
  };
  const html = await (await get('/', 'text/html')).text();
  check(html.includes('<title>Незабудка</title>'), 'заголовок страницы не заменён');
  check(!/\bElement\b/.test(html), 'в index.html осталось слово Element');
  // Иконки берём по именам из самой страницы: у новой версии Element хвосты будут другими.
  const linked = [...html.matchAll(/vector-icons\/[\w.]+\.png/g)].map((m) => `/${m[0]}`);
  const manifest = await (await get('/manifest.json', 'application/manifest+json')).json();
  check(manifest.name === 'Незабудка' && !manifest.related_applications, 'manifest не наш');
  const icons = [...new Set([...linked, ...manifest.icons.map((i) => i.src), ...[24, 120, 144, 152, 180, 512, 1024].map((n) => `/vector-icons/${n}.png`)])];
  check(linked.length >= 6, 'иконки в index.html не найдены');
  for (const path of icons) {
    const png = await (await get(path, 'image/png')).body(), size = +path.match(/(\d+)[\w.]*\.png$/)[1];
    check(png.readUInt32BE(16) === size && png.readUInt32BE(20) === size, `${path}: размер ${png.readUInt32BE(16)}`);
    check(png.equals(await (await get(`/brand/icons/${size}.png`, 'image/png')).body()), `${path}: иконка не наша`);
  }
  await get('/brand/logo.svg', 'image/svg+xml');
  await get('/brand/background.jpg', 'image/jpeg');
  await get('/brand/fonts/Onest.ttf', 'font/ttf');
  await get('/themes/element/img/logos/element-app-logo.png', 'image/png');
  const guide = await api.get('/mobile_guide/', { maxRedirects: 0 });
  check(guide.status() === 302 && guide.headers().location === '/#/home', `mobile_guide: ${guide.status()} ${guide.headers().location}`);
  console.log(`ok   имя, manifest, логотип, фон, шрифт и ${icons.length} иконок отдаются`);
}

async function room() {
  const post = async (path, data, token) => {
    const r = await api.post(`/_matrix/client/v3/${path}`, { data, headers: token ? { Authorization: `Bearer ${token}` } : {} });
    check(r.ok(), `${path}: ${r.status()} ${await r.text()}`);
    return r.json();
  };
  const tokens = {};
  for (const [user, name] of [[USER, 'Анна'], [OTHER, 'Борис']]) {
    execFileSync('scripts/add-user.sh', [user, `test-pass-${user}`]);
    const login = await post('login', { type: 'm.login.password', identifier: { type: 'm.id.user', user }, password: `test-pass-${user}` });
    tokens[user] = login.access_token;
    const r = await api.put(`/_matrix/client/v3/profile/${login.user_id}/displayname`, { data: { displayname: name }, headers: { Authorization: `Bearer ${login.access_token}` } });
    check(r.ok(), `имя: ${r.status()}`);
  }
  const { room_id } = await post('createRoom', { preset: 'private_chat', name: 'Дом', invite: [`@${USER}:busy-garden.internal`] }, tokens[OTHER]);
  await post(`join/${room_id}`, {}, tokens[USER]);
  for (const user of [USER, OTHER]) await post('logout', {}, tokens[user]);
  return room_id;
}

// Контраст видимых надписей с тем, что под ними. Надписи прямо на фоновой картинке так не измерить: их смотрим на снимке.
const contrast = (page) => page.evaluate(() => {
  const canvas = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { canvas.clearRect(0, 0, 1, 1); canvas.fillStyle = c; canvas.fillRect(0, 0, 1, 1); const [r, g, b, a] = canvas.getImageData(0, 0, 1, 1).data; return [r, g, b, a / 255]; };
  const over = (top, under) => under.map((u, i) => top[i] * top[3] + u * (1 - top[3]));
  const light = (c) => { const [r, g, b] = c.map((v) => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
  const bad = [];
  let seen = 0;
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const node = walk.currentNode, e = node.parentElement, text = node.data.trim();
    if (!text || /^(SCRIPT|STYLE|NOSCRIPT)$/.test(e.tagName) || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })
      || e.closest('[data-testid="avatar-img"],[role=presentation][class*=avatar],[aria-disabled=true],:disabled')) continue;
    const layers = [];
    let p = e, image = false;
    for (; p; p = p.parentElement) {
      const s = getComputedStyle(p), c = rgba(s.backgroundColor);
      if (s.backgroundImage !== 'none') { image = true; break; }
      if (c[3]) layers.push(c);
      if (c[3] === 1) break;
    }
    if (image) continue;
    const back = layers.reverse().reduce((under, c) => over(c, under), [255, 255, 255]);
    const front = over(rgba(getComputedStyle(e).color), back), [a, b] = [light(front), light(back)].sort((x, y) => y - x);
    const ratio = (a + .05) / (b + .05);
    seen++;
    if (ratio < 4.5) bad.push(`«${text.slice(0, 40)}» ${ratio.toFixed(2)} (${e.className})`);
  }
  return { bad, seen };
});

async function look(page, name, theme) {
  await page.waitForFunction((t) => document.body.classList.contains(`cpd-theme-${t}`), theme);
  await page.evaluate(() => document.fonts.ready);
  await page.mouse.move(0, 0);   // иначе на снимке подсвечена случайная строка
  const state = await page.evaluate(() => ({ loaded: [...document.fonts].some((f) => f.family.includes('Onest') && f.status === 'loaded'),
    family: getComputedStyle(document.body).fontFamily, title: document.title,
    bg: getComputedStyle(document.body).getPropertyValue('--cpd-color-bg-canvas-default').trim() }));
  await page.screenshot({ path: `${SHOTS}/brand-${name}.png` });
  check(state.loaded && state.family.includes('Onest'), `${name}: шрифт ${state.family}, загружен: ${state.loaded}`);
  check(state.title.startsWith('Незабудка'), `${name}: заголовок «${state.title}»`);
  check(state.bg.toUpperCase() === (theme === 'dark' ? '#1D1C1B' : '#FBFAF8'), `${name}: фон ${state.bg}`);
  const { bad, seen } = await contrast(page);
  check(seen > 3 && !bad.length, `${name}: слабый контраст:\n  ${bad.join('\n  ')}`);
}

async function open(name, theme, options) {
  const context = await browser.newContext({ ignoreHTTPSErrors: true, locale: 'ru-RU', colorScheme: theme, viewport: { width: 1280, height: 800 }, ...options });
  const page = await context.newPage(), failed = [];
  pages.push({ name, page, failed });
  page.setDefaultTimeout(30000);
  // Не ошибки: Element сначала спрашивает config.<адрес>.json и ищет сервер по внутреннему имени, которого в интернете нет.
  const ours = (r) => r.url().startsWith(BASE) && !/\/_matrix\/|\/config\.chat\.test\.json/.test(r.url());
  page.on('response', (r) => { if (r.status() >= 400 && ours(r)) failed.push(`${r.status()} ${r.url()}`); });
  page.on('requestfailed', (r) => { if (ours(r) && !/ERR_ABORTED/.test(r.failure()?.errorText)) failed.push(`${r.failure()?.errorText} ${r.url()}`); });
  await page.goto(BASE);   // с корня: телефон Element отсюда уводит на mobile_guide
  await page.locator('input[name=username]').waitFor();
  const text = await page.evaluate(() => document.body.innerText);
  check(text.includes(HONEST), `${name}: нет честной строки внизу`);
  check(!/element/i.test(text.replace(HONEST, '')), `${name}: на экране входа есть слово Element`);
  await look(page, `login-${name}`, theme);
  console.log(`ok   вход, ${name}: вид, имя, шрифт, контраст`);
  return page;
}

async function enter(page, user, id) {
  await page.locator('input[name=username]').fill(user);
  await page.locator('input[name=password]').fill(`test-pass-${user}`);
  await page.getByRole('button', { name: 'Войти' }).click();
  await page.locator('.mx_MatrixChat').waitFor();
  await page.addStyleTag({ content: '.mx_ToastContainer{display:none!important}' });   // подсказки закрывают список чатов
  await page.evaluate((r) => { location.hash = `#/room/${r}`; }, id);
  await page.locator('.mx_RoomView [role=textbox]').last().waitFor();
}

try {
  await files();
  const id = await room();
  const { userAgent, viewport, deviceScaleFactor, isMobile, hasTouch } = devices['Pixel 7'];
  const [anna, boris] = await Promise.all([open('light', 'light'), open('dark', 'dark'),
    open('phone', 'light', { userAgent, viewport, deviceScaleFactor, isMobile, hasTouch })]);
  await Promise.all([enter(anna, USER, id), enter(boris, OTHER, id)]);
  // Пишут из браузера, а не через API: сообщения настоящие, зашифрованные.
  for (const [from, to, text] of [[boris, anna, 'Купи, пожалуйста, хлеб'], [anna, boris, 'Уже в магазине. Что ещё?'],
    [boris, anna, 'Молоко. Рецепт пирога: https://example.org/pirog']]) {
    await from.locator('.mx_RoomView [role=textbox]').last().fill(text);
    await from.keyboard.press('Enter');
    await to.locator('.mx_EventTile').getByText(text.slice(0, 20)).last().waitFor();
  }
  await look(anna, 'chat-light', 'light');
  await look(boris, 'chat-dark', 'dark');
  // Те же цвета, выбранные в настройках вручную: это другие стили Element.
  await Promise.all([[anna, 'light', 'Незабудка'], [boris, 'dark', 'Незабудка тёмная']].map(async ([page, theme, name]) => {
    await page.evaluate((n) => localStorage.setItem('mx_local_settings', JSON.stringify({ ...JSON.parse(localStorage.getItem('mx_local_settings') ?? '{}'), theme: `custom-${n}` })), name);
    await page.reload();
    await page.locator('.mx_EventTile').getByText('Рецепт пирога').last().waitFor();
    await page.addStyleTag({ content: '.mx_ToastContainer{display:none!important}' });
    await look(page, `chat-custom-${theme}`, theme);
  }));
  await anna.setViewportSize({ width: 412, height: 800 });
  await look(anna, 'chat-narrow', 'light');
  for (const { name, failed } of pages) check(!failed.length, `${name}: не загрузилось:\n  ${failed.join('\n  ')}`);
  console.log('ok   чат светлый, тёмный и узкий: вид, шрифт, контраст; всё загрузилось');
} catch (error) {
  console.error('FAIL', error.message);
  for (const { name, page } of pages) await page.screenshot({ path: `${SHOTS}/brand-fail-${name}.png` }).catch(() => {});
  process.exitCode = 1;
} finally {
  await browser.close();
  await api.dispose();
}
