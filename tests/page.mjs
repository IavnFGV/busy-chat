// Страничка админ-бота: вход, весь путь, ошибки, темы, 320 px, разделение адресов, журналы. Telegram.WebApp поддельный.
// Снимки – в tests/results/page-*.png.
import { createHmac } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { chromium, request } from 'playwright';

const PAGE = 'https://chat-admin.test:8443', SHOTS = 'tests/results';
mkdirSync(SHOTS, { recursive: true });
const OWNER = +process.env.ADMIN_BOT_OWNER_ID, tag = Date.now().toString(36);
const check = (ok, text) => { if (!ok) throw new Error(text); };
const compose = (...args) => execFileSync('docker', ['compose', ...args], { encoding: 'utf8', maxBuffer: 1e8 });
const at = (host) => request.newContext({ baseURL: 'https://127.0.0.1:8443', ignoreHTTPSErrors: true, extraHTTPHeaders: { Host: host } });
const admin = await at('chat-admin.test:8443'), chat = await at('chat.test:8443'), stranger = await at('who-knows.test');
const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP *.test 127.0.0.1', '--ignore-certificate-errors'] });
const pages = {}, trouble = [], urls = [], codes = [];

function sign({ user = OWNER, token = process.env.ADMIN_BOT_TOKEN, when = Math.floor(Date.now() / 1000) } = {}) {
  const values = { auth_date: `${when}`, query_id: 'AAE', user: JSON.stringify({ id: user, first_name: 'Анна' }) };
  const text = Object.keys(values).sort().map((k) => `${k}=${values[k]}`).join('\n');
  const secret = createHmac('sha256', 'WebAppData').update(token).digest();
  return new URLSearchParams({ ...values, hash: createHmac('sha256', secret).update(text).digest('hex') }).toString();
}
// Вместо файла с telegram.org. Запоминает, о чём страничка просила Telegram.
const TELEGRAM = `(() => { const on = {}, set = window.__tg ?? {}; let back;
  window.Telegram = { WebApp: { initData: set.initData ?? '', colorScheme: set.scheme ?? 'light', version: '9.1', asked: { shown: false },
    isVersionAtLeast: () => true, ready() { this.asked.ready = true; }, expand() {}, setHeaderColor(c) { this.asked.header = c; }, setBackgroundColor() {},
    onEvent(name, f) { on[name] = f; }, openTelegramLink(url) { this.asked.link = url; },
    BackButton: { onClick(f) { back = f; }, offClick() { back = null; }, show() { Telegram.WebApp.asked.shown = true; }, hide() { Telegram.WebApp.asked.shown = false; } },
    turn(scheme) { this.colorScheme = scheme; on.themeChanged(); }, back() { back?.(); } } }; })();`;

async function open(name, { initData = sign(), scheme = 'light', width = 390, height = 700, script = true, routes = {}, ...options } = {}) {
  const context = await browser.newContext({ ignoreHTTPSErrors: true, locale: 'ru-RU', viewport: { width, height }, deviceScaleFactor: 2, ...options });
  const page = pages[name] = await context.newPage();
  page.setDefaultTimeout(20000);
  page.on('request', (r) => { urls.push(r.url()); if (!r.url().startsWith(PAGE) && r.url() !== 'https://telegram.org/js/telegram-web-app.js') trouble.push(`запрос наружу: ${r.url()}`); });
  page.on('console', (m) => { if (/Content Security Policy/.test(m.text())) trouble.push(m.text()); });
  page.on('pageerror', (e) => trouble.push(String(e)));
  await page.addInitScript((value) => { window.__tg = value; }, { initData, scheme });
  await page.route('https://telegram.org/**', (route) => script ? route.fulfill({ contentType: 'text/javascript', body: TELEGRAM }) : route.abort());
  for (const [path, answer] of Object.entries(routes)) await page.route(`**/api/${path}`, answer);
  await page.goto(PAGE);
  return page;
}
const calm = (page) => page.locator('svg:not([data-moving])').waitFor();
const shot = async (page, name) => { await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(300); await calm(page); await page.screenshot({ path: `${SHOTS}/page-${name}.png` }); };
const button = (page, name) => page.getByRole('button', { name, exact: true });
const heading = (page, name) => page.getByRole('heading', { name, exact: true }).waitFor();
const MAIN = 'Пригласить нового пользователя';
const asked = (page) => page.evaluate(() => Telegram.WebApp.asked);
const linkOf = (page) => page.getByLabel('Ссылка-приглашение').inputValue();
const error = (status, kind) => (route) => route.fulfill({ status, json: { error: kind } });
const list = () => execFileSync('scripts/invite.sh', ['list'], { encoding: 'utf8' });
const total = () => list().split('\n').filter((l) => /^\d{4}-/.test(l)).length;
// Выдуманный ответ бота для снимков и ошибок.
const SAMPLE = { code: '1234-5678-9012-3456', end: 1798300800, about: 'действует сутки, для одного человека', share: 'Приглашаю',
  link: 'https://forget-me-not-203-0-113-7.nip.io/invite/#1234-5678-9012-3456-1798300800' };

async function access() {
  const get = async (host, path, options) => { const r = await host.get(path, options); return { status: r.status(), text: await r.text(), headers: r.headers() }; };
  const signed = (data) => ({ headers: { 'X-Telegram-Init-Data': data } });
  const [me, forged, foreign, old, none, health] = await Promise.all([get(admin, '/api/me', signed(sign())), get(admin, '/api/me', signed(sign({ token: '1:other' }))),
    get(admin, '/api/me', signed(sign({ user: 999 }))), get(admin, '/api/me', signed(sign({ when: 1700000000 }))), get(admin, '/api/me'), get(admin, '/api/health')]);
  check(me.status === 200 && health.status === 200, `вход владельца: ${me.status}, здоровье: ${health.status}`);
  check(forged.status === 401 && none.status === 401 && old.status === 401 && old.text.includes('expired') && foreign.status === 403, 'пустили чужого');
  check(!Object.keys(me.headers).some((h) => h.startsWith('access-control')), 'на страничке открыт CORS');
  const big = await admin.post('/api/invites', { ...signed(sign()), data: 'x'.repeat(5000) });
  check(big.status() === 413, `большое тело: ${big.status()}`);

  const index = await get(admin, '/'), csp = index.headers['content-security-policy'];
  check(index.text.includes('/app.js') && csp.includes("script-src 'self' https://telegram.org;") && !/unsafe/.test(csp), `CSP: ${csp}`);
  for (const path of ['/_matrix/client/versions', '/_synapse/admin/v1/server_version', '/config.json', '/invite/', '/.well-known/matrix/client', '/brand/brand.js']) {
    check((await get(admin, path)).status === 404, `на адресе странички есть ${path}`);
  }
  for (const host of [chat, stranger]) {
    const home = await get(host, '/'), api = await get(host, '/api/me', signed(sign()));
    check(home.text.includes('Незабудка') && !home.text.includes('"/app.js"'), 'на адресе чата страничка');
    check(!api.text.includes('"ok"'), 'на адресе чата отвечает админка');
    check((await get(host, '/_matrix/client/versions')).status === 200, 'чат не отвечает');
  }
  console.log('ok   вход только по подписи владельца; на каждом адресе своё, неизвестный адрес ведёт в чат');
}

async function wholePath() {
  const before = total(), page = await open('light');
  await button(page, MAIN).waitFor();
  await shot(page, 'home');
  const posts = [];
  page.on('request', (r) => { if (r.method() === 'POST') posts.push(r.url()); });
  await button(page, MAIN).dblclick();
  await heading(page, 'Ссылка готова');
  const link = await linkOf(page), code = link.match(/^https:\/\/chat\.test:8443\/invite\/#(\d{4}(?:-\d{4}){3})-\d{10}$/)?.[1];
  codes.push(code);
  check(code && posts.length === 1 && total() === before + 1, `двойное нажатие: ${posts.length} запросов, ${total() - before} ссылок`);
  const about = await page.getByText('действует сутки').textContent();
  check(/^Ссылка действует сутки, для одного человека, до \d+ \S+, \d\d:\d\d\.$/.test(about), about);
  await page.locator('svg[data-mood=news]').waitFor();
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await button(page, 'Скопировать').click();
  await button(page, 'Скопировано').waitFor();
  check(await page.evaluate(() => navigator.clipboard.readText()) === link, 'скопировано не то');
  await button(page, 'Отправить').click();
  const sent = new URL((await asked(page)).link);
  check(sent.origin + sent.pathname === 'https://t.me/share/url' && !sent.hash && sent.searchParams.get('url') === link, `отправить: ${sent}`);
  check(sent.searchParams.get('text').endsWith('Ссылка действует сутки, для одного человека.'), sent.searchParams.get('text'));

  // Вторая ссылка, отключаем её. Первая при этом работает.
  await button(page, 'Пригласить ещё').click();
  await page.waitForFunction((old) => { const v = document.querySelector('textarea')?.value; return v && v !== old; }, link);
  const second = await linkOf(page);
  codes.push(second.match(/#(.{19})/)[1]);
  await button(page, 'Скопировать').waitFor();
  await button(page, 'Отключить ссылку').click();
  await heading(page, 'Ссылка отключена');
  check(await page.locator('textarea').count() === 0 && await page.evaluate(() => document.activeElement.tagName) === 'H2', 'отключённая ссылка видна или потерян фокус');
  await shot(page, 'off');
  check((await asked(page)).shown, 'нет «Назад» в шапке Telegram');
  await page.evaluate(() => Telegram.WebApp.back());
  await button(page, MAIN).waitFor();
  check(!(await asked(page)).shown && await button(page, MAIN).evaluate((b) => b === document.activeElement), '«Назад»: кнопка осталась или потерян фокус');

  // Ссылка настоящая: человек видит форму, регистрируется, владельцу приходит имя.
  const guest = await (await browser.newContext({ ignoreHTTPSErrors: true, locale: 'ru-RU' })).newPage();
  await guest.goto(link);
  await guest.getByRole('heading', { name: 'Добро пожаловать' }).waitFor();
  await guest.goto(second);
  await guest.getByRole('heading', { name: 'Ссылка больше не действует' }).waitFor();
  const user = `nina-${tag}`, body = { username: user, password: `Long-pass-${user}` };
  const post = async (data) => (await chat.post('/_matrix/client/v3/register', { data })).json();
  const { session } = await post({ ...body, auth: { type: 'm.login.dummy' } });
  check((await post({ ...body, auth: { type: 'm.login.registration_token', token: code, session } })).user_id, 'по ссылке не зарегистрироваться');
  await chat.post('http://127.0.0.1:8444/push', { data: { message: { message_id: 1, from: { id: 999 }, chat: { id: 999, type: 'private' }, text: 'будим бота' } } });
  for (let i = 0; ; i++) {
    const { sent: all } = await (await chat.get('http://127.0.0.1:8444/sent')).json();
    if (all.some((m) => m.text?.includes(user))) {
      const menu = all.filter((m) => m.method === 'setChatMenuButton');
      check(menu.length === 1 && menu[0].chat_id === OWNER && menu[0].menu_button.web_app.url === `${PAGE}/`, `кнопка меню: ${JSON.stringify(menu)}`);
      break;
    }
    check(i < 60, 'бот не сообщил о новом человеке');
    await new Promise((r) => setTimeout(r, 500));
  }
  console.log('ok   весь путь: одна ссылка на двойное нажатие, скопировать, отправить, отключить, ещё; по ссылке входят');
}

async function looks() {
  const routes = { me: (r) => r.fulfill({ json: { ok: true } }), invites: (r) => r.fulfill({ json: SAMPLE }) };
  const light = await open('sample', { routes });
  await button(light, MAIN).click();
  await heading(light, 'Ссылка готова');
  await shot(light, 'link');
  const page = await open('dark', { scheme: 'dark', width: 320, height: 640, routes });
  await button(page, MAIN).waitFor();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');   // всё с клавиатуры
  await heading(page, 'Ссылка готова');
  const wide = await page.evaluate(() => [document.documentElement.scrollWidth, ...[...document.querySelectorAll('button, textarea, h2, p')].map((n) => n.getBoundingClientRect().right)]);
  check(Math.max(...wide) <= 320, `не помещается в 320: ${wide}`);
  await shot(page, 'dark-320');
  // Контраст текста в обеих темах, правило сада – не ниже 4,5.
  const contrast = () => page.evaluate(() => {
    const rgb = (c) => c.match(/[\d.]+/g).map(Number), light = (c) => c.slice(0, 3).map((v) => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((s, v, i) => s + v * [.2126, .7152, .0722][i], 0);
    const back = (n) => { for (; n; n = n.parentElement) { const c = rgb(getComputedStyle(n).backgroundColor); if (c.length < 4 || c[3] === 1) return c; } return [255, 255, 255]; };
    return Math.min(...[...document.querySelectorAll('button, textarea, h1, h2, p')].map((n) => { const [a, b] = [light(rgb(getComputedStyle(n).color)), light(back(n))].sort((x, y) => y - x); return (a + .05) / (b + .05); }));
  });
  check(await contrast() >= 4.5, `контраст, тёмная: ${await contrast()}`);
  await page.evaluate(() => Telegram.WebApp.turn('light'));
  await page.waitForTimeout(600);
  check(await contrast() >= 4.5 && await page.evaluate(() => getComputedStyle(document.body).backgroundColor) === 'rgb(251, 250, 248)', 'тема не сменилась вслед за Telegram');
  check((await asked(page)).header.toUpperCase() === '#FBFAF8', 'шапка Telegram осталась прежнего цвета');
  console.log('ok   тёмная тема, 320 px, клавиатура, контраст, смена темы на ходу');
}

async function troubles() {
  await Promise.all([
    ['outside', { initData: '' }, 'Откройте из Telegram'], ['foreign', { initData: sign({ user: 999 }) }, 'Это не ваша страничка'],
    ['expired', { initData: sign({ when: 1700000000 }) }, 'Страничка открыта слишком давно'], ['forged', { initData: sign({ token: '1:x' }) }, 'Не получилось узнать вас'],
    ['noscript', { script: false }, 'Откройте из Telegram'],
  ].map(async ([name, options, words]) => {
    const page = await open(name, options);
    await heading(page, words);
    check(await button(page, MAIN).count() === 0 && await button(page, 'Повторить').count() === 0, `${name}: лишняя кнопка`);
    if (name === 'expired') await shot(page, name);
    await page.context().close(); delete pages[name];
  }));
  // Связь пропала при входе, потом при создании: повтор идёт с тем же номером попытки.
  const keys = [];
  let broken = true;
  const page = await open('offline', { routes: {
    me: (r) => broken ? r.abort() : r.fulfill({ json: { ok: true } }),
    invites: (r) => { keys.push(r.request().postDataJSON().key); return broken ? r.abort() : r.fulfill({ json: SAMPLE }); },
    'invites/off': error(503, 'off') } });
  await heading(page, 'Нет связи');
  await shot(page, 'offline');
  broken = false;
  await button(page, 'Повторить').click();
  await button(page, MAIN).waitFor();
  broken = true;
  await button(page, MAIN).click();
  await heading(page, 'Нет связи');
  broken = false;
  await button(page, 'Повторить').click();
  await heading(page, 'Ссылка готова');
  check(keys.length === 2 && keys[0] === keys[1], 'повтор создал бы вторую ссылку');
  await button(page, 'Отключить ссылку').click();
  await heading(page, 'Бот сейчас не отвечает');
  check(await page.locator('textarea').isVisible(), 'сбой отключения спрятал ссылку');
  await shot(page, 'off-failed');
  console.log('ok   не из Telegram, чужой, устаревшая и поддельная подпись, нет связи, бот не отвечает');
}

async function motion() {
  const me = (r) => r.fulfill({ json: { ok: true } });
  const slow = await open('waiting', { routes: { me, invites: () => {} } });   // ответа нет: цветок ждёт
  await button(slow, MAIN).click();
  await slow.getByText('Создаю ссылку…').waitFor();
  const petals = () => slow.evaluate(() => [...document.querySelectorAll('svg path')].map((p) => p.getAttribute('d')).join());
  await slow.waitForTimeout(1500);
  const first = await petals();
  await slow.waitForTimeout(200);
  check(await petals() !== first && await slow.locator('svg[data-mood=wait][data-moving]').count() === 1, 'цветок не показывает ожидание');
  await slow.screenshot({ path: `${SHOTS}/page-waiting.png` });
  const still = await open('still', { reducedMotion: 'reduce', routes: { me } });
  await button(still, MAIN).waitFor();
  const quiet = await still.evaluate(async () => {
    const d = () => [...document.querySelectorAll('svg path')].map((p) => p.getAttribute('d')).join();
    const before = d(); document.querySelector('svg').dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch' }));
    await new Promise((r) => setTimeout(r, 300));
    return before === d() && !document.querySelector('[data-moving]') && document.getAnimations().length === 0;
  });
  check(quiet, 'движение при выключенной анимации');
  console.log('ok   ожидание видно по цветку; с выключенной анимацией всё стоит');
}

try {
  await access();
  await Promise.all([wholePath(), looks(), troubles(), motion()]);
  check(!trouble.length, trouble.join('\n'));
  check(!urls.some((u) => codes.some((c) => u.includes(c)) || /hash=|auth_date/.test(u)), 'подпись или код в адресе запроса');

  // Память и процессы после работы: пределы контейнера – 96 МБ и 32.
  const [memory, processes] = execFileSync('docker', ['stats', '--no-stream', '--format', '{{.MemUsage}}|{{.PIDs}}', compose('ps', '-q', 'admin-bot').trim()], { encoding: 'utf8' }).trim().split('|');
  check(+processes <= 16 && parseFloat(memory) < 72 && memory.includes('MiB /'), `мало запаса: ${memory}, процессов ${processes}`);

  // Перебор упирается в предел.
  const flood = await Promise.all(Array.from({ length: 60 }, () => admin.get('/api/me')));
  const slow = flood.find((r) => r.status() === 429);
  check(slow && (await slow.json()).error === 'slow', 'перебор не остановлен');

  // Бот выключен: страничка говорит словами, чат работает.
  compose('stop', 'admin-bot');
  await new Promise((r) => setTimeout(r, 11000));   // router забывает старый адрес бота через 10 секунд
  const page = await open('bot-off');
  await heading(page, 'Бот сейчас не отвечает');
  check((await chat.get('/_matrix/client/versions')).ok() && (await chat.get('/')).ok(), 'без бота не работает чат');
  compose('start', 'admin-bot');
  await new Promise((r) => setTimeout(r, 11000));
  await button(page, 'Повторить').click();
  await button(page, MAIN).waitFor();
  const log = compose('logs', '--no-log-prefix', 'admin-bot', 'router', 'synapse');
  check(!codes.some((c) => log.includes(c)) && !/hash=|auth_date|Анна/.test(log) && !log.includes('test-token') && !log.includes(`nina-${tag}`), 'в журнале подпись, код или имя');
  console.log(`ok   перебор остановлен, бот выключен – понятно и чат жив, в журналах чисто; бот занимает ${memory}, процессов ${processes}`);
} catch (error) {
  console.error('FAIL', error.message, trouble.join('\n'));
  for (const [name, page] of Object.entries(pages)) await page.screenshot({ path: `${SHOTS}/page-fail-${name}.png` }).catch(() => {});
  console.error(compose('logs', '--tail', '15', 'admin-bot', 'router'));
  process.exitCode = 1;
} finally {
  await browser.close();
  await Promise.all([admin, chat, stranger].map((c) => c.dispose()));
}
