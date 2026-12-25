// Бренд «Незабудка» поверх Element Web: файлы, имя, шрифт, контраст, светлая и тёмная тема, телефон, движение цветка.
// Снимки – в tests/results/brand-*.png. Люди на них выдуманные.
import { execFileSync } from 'node:child_process';
import { chromium, devices, request } from 'playwright';
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';

const BASE = 'https://chat.test:8443', SHOTS = 'tests/results', HONEST = 'Основано на открытом коде Element. С компанией Element не связано';
mkdirSync(SHOTS, { recursive: true });
const tag = Date.now().toString(36), USER = `anna-${tag}`, OTHER = `boris-${tag}`;
const check = (ok, text) => { if (!ok) throw new Error(text); };
const api = await request.newContext({ baseURL: 'https://127.0.0.1:8443', ignoreHTTPSErrors: true });
const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream',
  '--host-resolver-rules=MAP chat.test 127.0.0.1', '--ignore-certificate-errors'] });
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
  await get('/brand/brand.js', 'text/javascript');
  await get('/brand/background.jpg', 'image/jpeg');
  await get('/brand/fonts/Onest.ttf', 'font/ttf');
  await get('/themes/element/img/logos/element-app-logo.png', 'image/png');
  const guide = await api.get('/mobile_guide/', { maxRedirects: 0 });
  check(guide.status() === 302 && guide.headers().location === '/#/home', `mobile_guide: ${guide.status()} ${guide.headers().location}`);
  console.log(`ok   имя, manifest, логотип, фон, шрифт и ${icons.length} иконок отдаются`);
}

async function rooms() {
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
  const ids = [];
  for (const name of ['Дача', 'Дом']) {
    const { room_id } = await post('createRoom', { preset: 'private_chat', name, invite: [`@${USER}:forget-me-not`] }, tokens[OTHER]);
    await post(`join/${room_id}`, {}, tokens[USER]);
    ids.unshift(room_id);
  }
  for (const user of [USER, OTHER]) await post('logout', {}, tokens[user]);
  return ids;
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

// ---- Движение цветка ----
const rays = (page) => page.evaluate(() => [...document.querySelectorAll('.brand-flower path')].map((e) => e.getAttribute('d')).join());
const calm = (page) => page.waitForFunction(() => !document.querySelector('.brand-flower[data-moving]'));
// Записывает рисунок на каждом кадре, пока цветок не остановится. Возвращает число разных кадров и самый большой рывок (поле 1024).
const record = (page) => page.evaluate(() => { window.__film = new Promise((done) => {
  const all = [], flower = document.querySelector('.brand-flower');
  let moved = false;
  const shot = () => {
    all.push([...flower.querySelectorAll('path')].map((e) => e.getAttribute('d')));
    const moving = 'moving' in flower.dataset;
    moved ||= moving;
    if (!moved || moving) return requestAnimationFrame(shot);
    const start = (d) => d.slice(1).split('L', 1)[0].split(' ').map(Number);
    const jumps = all.slice(1).flatMap((f, n) => f.map((d, k) => { const [a, b] = [start(d), start(all[n][k])]; return Math.hypot(a[0] - b[0], a[1] - b[1]); }));
    done({ frames: new Set(all.map(String)).size, jump: Math.max(...jumps) });
  };
  shot();
}); });
const film = (page) => page.evaluate(() => window.__film);

// go – что заставляет цветок качаться, stop – что его отпускает.
async function sways(page, name, go, stop) {
  await page.locator('.brand-flower').first().waitFor();
  await calm(page);
  const before = await rays(page);
  await record(page);
  await go();
  await page.waitForTimeout(700);
  const during = await rays(page);
  await stop?.();
  await calm(page);
  const { frames, jump } = await film(page);
  check(during !== before && frames > 5, `${name}: цветок не качается, разных кадров ${frames}`);
  check(jump < 12, `${name}: рывок ${jump.toFixed(1)}`);
  check(await rays(page) === before, `${name}: цветок не вернулся в исходный вид`);
}
const hover = (page, name) => sways(page, name, () => page.locator('.brand-flower').hover(), () => page.mouse.move(0, 0));

async function look(page, name, theme) {
  await page.waitForFunction((t) => document.body.classList.contains(`cpd-theme-${t}`), theme);
  await page.evaluate(() => document.fonts.ready);
  await page.mouse.move(0, 0);   // иначе на снимке подсвечена случайная строка
  await calm(page);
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

async function open(name, theme, options, prepare) {
  const context = await browser.newContext({ ignoreHTTPSErrors: true, locale: 'ru-RU', colorScheme: theme, viewport: { width: 1280, height: 800 }, ...options });
  const page = await context.newPage(), failed = [];
  pages.push({ name, page, failed });
  page.setDefaultTimeout(30000);
  await prepare?.(page);
  // Не ошибки: Element сначала спрашивает config.<адрес>.json, звонок – свой необязательный config.json, и ещё он ищет сервер по внутреннему имени, которого в интернете нет.
  const ours = (r) => r.url().startsWith(BASE) && !/\/_matrix\/|\/config\.chat\.test\.json|\/element-call\/config\.json/.test(r.url());
  page.on('response', (r) => { if (r.status() >= 400 && ours(r)) failed.push(`${r.status()} ${r.url()}`); });
  page.on('requestfailed', (r) => { if (ours(r) && !/ERR_ABORTED/.test(r.failure()?.errorText)) failed.push(`${r.failure()?.errorText} ${r.url()}`); });
  page.on('console', (m) => { if (m.text().startsWith('brand.js')) failed.push(m.text()); });
  await page.goto(BASE);   // с корня: телефон Element отсюда уводит на mobile_guide
  await page.locator('input[name=username]').waitFor();
  const text = await page.evaluate(() => document.body.innerText);
  check(text.includes(HONEST), `${name}: нет честной строки внизу`);
  check(!/element/i.test(text.replace(HONEST, '')), `${name}: на экране входа есть слово Element`);
  check(!/forget-me-not|поставщик/i.test(text), `${name}: на экране входа виден адрес сервера`);
  await look(page, `login-${name}`, theme);
  console.log(`ok   вход, ${name}: вид, имя, шрифт, контраст`);
  return page;
}

// Цветок на экране входа: мышь, клавиатура, касание, выключенная анимация, не загрузившийся скрипт.
async function motion(light, phone) {
  const file = [...(await (await api.get('/brand/logo.svg')).text()).matchAll(/<path[^>]* d="([^"]+)"/g)].map((m) => m[1]).join();
  check(await rays(light) === file, 'цветок в покое не такой, как logo.svg');
  await hover(light, 'мышь');
  // На входе логотип не ссылка. Проверяем на своей: такой он был бы на странице приветствия.
  await light.evaluate(() => document.body.insertAdjacentHTML('afterbegin', '<a id="probe" href="#/login" style="position:fixed;width:99px"><img src="/brand/logo.svg"></a>'));
  await sways(light, 'клавиатура', () => light.evaluate(() => document.getElementById('probe').focus({ focusVisible: true })), () => light.evaluate(() => document.activeElement.blur()));
  await light.evaluate(() => document.getElementById('probe').remove());
  await light.waitForFunction(() => document.querySelectorAll('.brand-flower').length === 1);
  await sways(phone, 'касание', () => phone.locator('.brand-flower').tap());

  // Без движения и без скрипта на экране обычная картинка, и выглядит она как живой цветок в покое.
  const shot = (page) => page.screenshot({ clip: { x: 330, y: 130, width: 120, height: 130 } });
  const alive = await shot(light);
  const plain = async (page, name) => {
    const img = page.locator('.mx_AuthHeaderLogo img');
    await img.waitFor();
    check(await page.locator('.brand-flower').count() === 0, `${name}: цветок живой, а не должен`);
    await img.hover();
    const first = await shot(page);
    await page.waitForTimeout(400);
    check(first.equals(await shot(page)), `${name}: картинка меняется`);
    const [a, b] = await Promise.all([alive, first].map((s) => sharp(s).removeAlpha().raw().toBuffer()));
    const far = a.reduce((n, v, i) => n + (Math.abs(v - b[i]) > 40), 0) / a.length;
    check(a.length === b.length && far < .005, `${name}: картинка и живой цветок различаются, ${(far * 100).toFixed(1)} % точек`);
  };
  const [reduced, broken] = await Promise.all([open('reduced', 'light', { reducedMotion: 'reduce' }),
    open('no-script', 'light', {}, (page) => page.route('**/brand/brand.js', (route) => route.abort('aborted')))]);
  await plain(reduced, 'анимация выключена');
  await plain(broken, 'скрипт не загрузился');
  // Блок сервера спрятан, а ошибки остались: сервер недоступен, пароль неверный.
  await reduced.locator('input[name=username]').fill(USER);
  await reduced.locator('input[name=password]').fill('не тот');
  await reduced.getByRole('button', { name: 'Войти' }).click();
  await reduced.locator('.mx_Login_error').waitFor();
  await broken.route('**/_matrix/client/versions', (route) => route.abort());
  await broken.reload();
  await broken.locator('.mx_Login_serverError').waitFor();
  await broken.screenshot({ path: `${SHOTS}/brand-server-error.png` });
  await reduced.context().close(); await broken.context().close();
  console.log('ok   цветок: мышь, клавиатура, касание; без анимации и без скрипта – прежняя картинка');
}

// Маленькие цветки в чате от настоящих событий: Борис печатает, пишет и звонит, смотрит Анна.
// Размах каждого лепестка за время ms: насколько сдвигалось начало его среднего контура (поле 1024).
const swing = (page, where, ms) => page.locator(`${where} .brand-bud`).evaluate((bud, ms) => new Promise((done) => {
  const all = [], until = performance.now() + ms;
  const shot = () => {
    const d = [...bud.querySelectorAll('path')], n = d.length / 5;
    all.push([0, 1, 2, 3, 4].map((i) => d[i * n + (n >> 1)].getAttribute('d').match(/[-\d.]+/g).map(Number)));
    if (performance.now() < until) return requestAnimationFrame(shot);
    done([0, 1, 2, 3, 4].map((i) => Math.max(...all[0][i].map((_, k) => Math.max(...all.map((f) => f[i][k])) - Math.min(...all.map((f) => f[i][k]))))));
  };
  shot();
}), ms);
async function buds(anna, boris, dom, dacha) {
  const box = (page) => page.locator('.mx_RoomView [role=textbox]').last();
  const say = async (text) => { await box(boris).fill(text); await boris.keyboard.press('Enter'); };
  const go = async (page, id) => { await page.evaluate((r) => { location.hash = `#/room/${r}`; }, id); await box(page).waitFor(); };

  const tile = '.mx_WhoIsTypingTile';
  await box(boris).pressSequentially('Сейчас', { delay: 60 });
  await anna.locator(`${tile} .brand-bud[data-moving]`).waitFor();
  const typing = await swing(anna, tile, 1600);
  check(typing.every((s) => s > 20), `печатает: лепестки не прикрываются ${typing}`);
  const { bad } = await contrast(anna);
  check(!bad.length, `печатает: слабый контраст ${bad}`);
  await anna.screenshot({ path: `${SHOTS}/brand-typing.png` });
  check(await anna.locator(tile).evaluate((e) => { const h = e.offsetHeight, bud = e.querySelector('.brand-bud'); bud.style.display = 'none'; const same = h === e.offsetHeight; bud.style.display = ''; return same; }), 'печатает: строка стала выше');
  await box(boris).fill('');
  await anna.locator(tile).waitFor({ state: 'detached' });
  check(await anna.locator('.mx_RoomView .brand-bud, .mx_ToastContainer .brand-bud').count() === 0, 'печатает: цветок остался после надписи');

  const row = anna.locator('.mx_RoomListItemView', { hasText: 'Дом' }), bud = row.locator('.brand-bud');
  // Element снимает число, только если человек перед экраном: двигаем мышь над перепиской.
  const read = async () => {
    for (let n = 0; n < 100 && await bud.count(); n++) { await anna.mouse.move(700 + n % 2 * 50, 400); await anna.waitForTimeout(150); }
    check(await bud.count() === 0, 'прочитано, а цветок в списке остался');
  };
  await read();
  await go(anna, dacha);
  const unread = async (n) => row.getByText(String(n), { exact: true }).waitFor();
  const height = await row.evaluate((e) => e.offsetHeight);
  // Записываем в самой странице: раскрытие короткое, снаружи его можно не застать.
  await anna.evaluate(() => { window.__opened = []; const loop = () => { const b = document.querySelector('.mx_RoomListItemView .brand-bud[data-moving]');
    if (b) window.__opened.push(b.querySelectorAll('path')[1].getAttribute('d')); requestAnimationFrame(loop); }; loop(); });
  const opened = () => anna.evaluate(() => new Set(window.__opened.splice(0)).size);
  for (const n of [1, 2]) {
    await say(`Сообщение ${n}`);
    await unread(n);
    await bud.and(anna.locator(':not([data-moving])')).waitFor();
    check(await opened() > 5, `новое сообщение ${n}: розовый лепесток не раскрывался`);
  }
  check(await row.evaluate((e) => e.offsetHeight) === height, 'новое сообщение: строка стала выше');
  await anna.screenshot({ path: `${SHOTS}/brand-unread.png` });
  await anna.emulateMedia({ reducedMotion: 'reduce' });
  await say('Сообщение 3');
  await unread(3);
  check(await bud.count() === 1 && await opened() === 0, 'анимация выключена, а лепесток двигался');
  await anna.emulateMedia({ reducedMotion: 'no-preference' });
  await go(anna, dom);
  await read();

  const toast = '.mx_IncomingCallToast_title';
  await boris.locator('header').last().getByRole('button', { name: 'Видеовызов' }).click();
  await boris.frameLocator('iframe').first().getByRole('button', { name: 'Присоединиться' }).click();
  await anna.locator(`${toast} .brand-bud[data-moving]`).waitFor();
  const ring = await swing(anna, toast, 2000);
  check(ring.every((s) => s > 10) && ring[1] > 1.5 * Math.max(ring[0], ring[2]), `звонок: цветок не качается ${ring}`);
  await anna.screenshot({ path: `${SHOTS}/brand-ring.png` });
  await anna.locator('.mx_IncomingCallToast').getByRole('button', { name: 'Войти' }).click({ trial: true });   // кнопка доступна
  await anna.locator('.mx_IncomingCallToast').getByRole('button', { name: 'Отклонить' }).click();
  await anna.locator(toast).waitFor({ state: 'detached' });
  check(await anna.locator('.mx_RoomView .brand-bud, .mx_ToastContainer .brand-bud').count() === 0, 'звонок: цветок остался после окошка');
  await boris.reload();   // выходит из звонка
  await boris.locator('.mx_RoomView').waitFor();
  await hideToasts(boris);
  console.log('ok   цветок в чате: печатает, новое сообщение, звонок; строки не прыгают, кнопки нажимаются');
}

// Домашняя страница Element показывает логотип тем, у кого есть аватар. Потом выход: вход рисуется заново.
async function home(page) {
  await page.evaluate(() => { location.hash = '#/home'; });
  await hover(page, 'домашняя страница');
  await look(page, 'home', 'dark');
  await page.locator('.mx_UserMenu').first().click();
  await page.getByRole('menuitem', { name: 'Все настройки' }).click();
  await page.getByRole('button', { name: 'Удалить это устройство' }).click();
  await page.getByRole('button', { name: 'Всё равно удалить устройство' }).click();
  await page.locator('.mx_AuthHeaderLogo .brand-flower[data-moving]').waitFor();   // снова раскрывается
  await hover(page, 'после выхода');
  check(await page.locator('.brand-flower').count() === 1, 'после выхода остался лишний цветок');
  console.log('ok   цветок: домашняя страница и снова вход после выхода');
}

// Чат не предлагает отправить ссылку matrix.to: ни в «Начать чат», ни в поиске людей. Сами места в Element есть, но спрятаны.
async function noLink(page, id) {
  const hidden = async (css, name) => {
    const link = page.locator(css);
    await link.waitFor({ state: 'attached' });   // пропало само – Element изменился, проверьте, куда ссылка делась
    check(!await link.isVisible(), `${name}: видна ссылка-приглашение`);
    check(await page.locator('[role=dialog] a[href*="matrix.to"]:visible').count() === 0, `${name}: есть ссылка matrix.to`);
    check(!/matrix\.to|ссылк/i.test(await page.locator('[role=dialog]').last().innerText()), `${name}: осталось слово о ссылке`);
    await page.screenshot({ path: `${SHOTS}/brand-no-link-${name}.png` });
    await page.keyboard.press('Escape');
    await link.waitFor({ state: 'detached' });
  };
  // Приглашение в комнату: в подсказке Element прятал ту же ссылку под словами «поделитесь этой комнатой».
  await page.evaluate((r) => { location.hash = `#/room/${r}`; }, id);
  await page.locator('.mx_RoomView [role=textbox]').last().waitFor();
  await page.evaluate((r) => window.mxDispatcher.dispatch({ action: 'view_invite', roomId: r }), id);
  const dialog = page.locator('.mx_InviteDialog_other, [role=dialog]').last();
  await dialog.locator('.mx_InviteDialog_helpText').waitFor();
  check(await dialog.locator('a[href*="matrix.to"]').count() === 0, 'приглашение в комнату: есть ссылка matrix.to');
  await page.screenshot({ path: `${SHOTS}/brand-no-link-room.png` });
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached' });
  await page.evaluate(() => { location.hash = '#/home'; });
  await page.locator('.mx_HomePage_button_sendDm').click();
  await hidden('.mx_InviteDialog_footer_link', 'start');
  await page.keyboard.press('Control+k');
  await page.locator('#mx_SpotlightDialog_button_startChat').click();
  await page.locator('.mx_SpotlightDialog input').fill('кого здесь нет');
  await hidden('.mx_SpotlightDialog_inviteLink', 'search');
  console.log('ok   ссылки matrix.to нет: «Начать чат» и поиск людей');
}

// Подсказки закрывают список чатов. Окошко звонка не прячем.
const hideToasts = (page) => page.addStyleTag({ content: '.mx_ToastContainer:not(:has(.mx_IncomingCallToast)){display:none!important}' });

async function enter(page, user, id) {
  await page.locator('input[name=username]').fill(user);
  await page.locator('input[name=password]').fill(`test-pass-${user}`);
  await page.getByRole('button', { name: 'Войти' }).click();
  await page.locator('.mx_MatrixChat').waitFor();
  await hideToasts(page);
  await page.evaluate((r) => { location.hash = `#/room/${r}`; }, id);
  await page.locator('.mx_RoomView [role=textbox]').last().waitFor();
}

try {
  await files();
  const [id, other] = await rooms();
  const { userAgent, viewport, deviceScaleFactor, isMobile, hasTouch } = devices['Pixel 7'];
  const [anna, boris, phone] = await Promise.all([open('light', 'light'), open('dark', 'dark'),
    open('phone', 'light', { userAgent, viewport, deviceScaleFactor, isMobile, hasTouch })]);
  await motion(anna, phone);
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
    await hideToasts(page);
    await look(page, `chat-custom-${theme}`, theme);
  }));
  await buds(anna, boris, id, other);
  await anna.setViewportSize({ width: 412, height: 800 });
  await look(anna, 'chat-narrow', 'light');
  await boris.evaluate(async () => {   // аватар, чтобы увидеть логотип на домашней странице
    const client = window.mxMatrixClientPeg.get(), blob = await (await fetch('/brand/icons/180.png')).blob();
    await client.setAvatarUrl((await client.uploadContent(blob, { type: 'image/png' })).content_uri);
  });
  await noLink(boris, id);
  await home(boris);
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
