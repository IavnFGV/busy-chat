// Чат в Firefox и WebKit (на нём Safari): вход, оформление, движения, сообщение, приглашение. Снимки – tests/results/<браузер>-*.png.
// Запуск: node tests/browsers.mjs firefox | webkit. Камеру в WebKit для Linux не подделать, поэтому звонок – только
// Firefox с Chromium: SECOND=firefox node tests/call.mjs.
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import * as playwright from 'playwright';
import { launch } from './launch.mjs';

const which = process.argv[2], BASE = 'https://chat.test:8443', SHOTS = 'tests/results', tag = `${Date.now().toString(36)}-${which}`;   // браузеры идут рядом, имена разные
mkdirSync(SHOTS, { recursive: true });
const check = (ok, text) => { if (!ok) throw new Error(text); };
const { browser, away } = await launch(which);
const api = await playwright.request.newContext({ baseURL: 'https://127.0.0.1:8443', ignoreHTTPSErrors: true });
const trouble = [], pages = {};
async function open(name, options = {}) {
  const page = pages[name] = await (await browser.newContext({ ignoreHTTPSErrors: true, locale: 'ru-RU', viewport: { width: 1280, height: 800 }, ...options })).newPage();
  page.setDefaultTimeout(60000);
  page.on('pageerror', (e) => trouble.push(`${name}: ${e.message}`));
  return page;
}
const shot = (page, name) => page.screenshot({ path: `${SHOTS}/${which}-${name}.png` });

try {
  const user = `rita-${tag}`, code = execFileSync('scripts/invite.sh', { encoding: 'utf8' }).match(/\/invite\/#\S+/)[0];
  // Приглашение: форма и сразу чат.
  const page = await open('invite');
  await page.goto(BASE + code);
  await page.getByRole('heading', { name: 'Добро пожаловать' }).waitFor();
  await page.evaluate(() => document.fonts.ready);
  check(await page.evaluate(() => [...document.fonts].some((f) => /Onest/.test(f.family) && f.status === 'loaded')), 'шрифт не загрузился');
  await page.fill('#shown', 'Рита'); await page.fill('#username', user); await page.fill('#password', `Long-pass-${user}`);
  await shot(page, 'invite');
  await page.getByRole('button', { name: 'Создать аккаунт' }).click();
  await page.waitForURL(/#\/home/);
  await page.locator('.mx_HomePage, .mx_LeftPanel, .mx_RoomListPanel').first().waitFor();
  await page.waitForTimeout(1500);
  await shot(page, 'home');
  console.log(`ok   ${which}: приглашение, шрифт, сразу в чате`);

  // Собеседник пишет через API, человек отвечает из браузера: значит, синхронизация и отправка живые.
  const post = async (path, data, token, method = 'post') => { const r = await api[method](`/_matrix/client/v3/${path}`, { data, headers: token ? { Authorization: `Bearer ${token}` } : {} }); check(r.ok(), `${path}: ${r.status()} ${await r.text()}`); return r.json(); };
  execFileSync('scripts/add-user.sh', [`fedor-${tag}`, `test-pass-${tag}`]);
  const fedor = await post('login', { type: 'm.login.password', identifier: { type: 'm.id.user', user: `fedor-${tag}` }, password: `test-pass-${tag}` });
  const { room_id: room } = await post('createRoom', { name: 'Дача', preset: 'private_chat', invite: [`@${user}:forget-me-not`] }, fedor.access_token);
  await page.goto(`${BASE}/#/room/${room}`);
  await page.getByRole('button', { name: /^(Принять|Присоединиться|Accept|Join)/ }).first().click();
  const box = page.getByRole('textbox', { name: /сообщен|message/i }).last();
  await box.waitFor();
  await box.click();
  await page.keyboard.type('Приеду в субботу');
  await page.keyboard.press('Enter');
  await page.locator('.mx_EventTile_last, .mx_EventTile').getByText('Приеду в субботу').first().waitFor();
  // Дошло ли, видит собеседник на сервере. Комната зашифрована, поэтому видно только, что сообщение есть.
  for (let i = 0; ; i++) {
    const { chunk } = await post(`rooms/${room}/messages?dir=b&limit=20`, undefined, fedor.access_token, 'get');
    if (chunk.some((e) => e.type === 'm.room.encrypted' && e.sender.startsWith(`@${user}:`))) break;
    check(i < 40, 'сообщение не дошло до сервера');
    await page.waitForTimeout(500);
  }
  await page.waitForTimeout(700);
  await shot(page, 'room');
  console.log(`ok   ${which}: комната, сообщение ушло`);

  // Вход паролем: цветок на экране входа, светлая и тёмная тема, движение под мышью.
  await Promise.all(['light', 'dark'].map(async (colorScheme) => {
    const login = await open(colorScheme, { colorScheme });
    await login.goto(`${BASE}/#/login`);
    await login.locator('input[name=password], input[type=password]').first().waitFor();
    // Цветок раскрылся и стоит: лепестки больше не меняются.
    const petals = () => login.evaluate(() => [...document.querySelectorAll('.mx_AuthPage svg path')].map((p) => p.getAttribute('d')).join());
    let before = null, now = await petals();
    for (let i = 0; before !== now; i++) { check(i < 30, 'цветок не останавливается'); await login.waitForTimeout(1000); before = now; now = await petals(); }
    check(now.length > 500, `цветок не нарисован: ${now.length}`);
    await shot(login, `login-${colorScheme}`);
    check(await login.title().then((t) => t.includes('Незабудка')), `заголовок: ${await login.title()}`);
    const font = await login.evaluate(() => getComputedStyle(document.querySelector('.mx_AuthPage')).fontFamily);
    check(/Onest/.test(font), `шрифт входа: ${font}`);
  }));
  console.log(`ok   ${which}: вход, светлая и тёмная тема`);

  const phone = await open('phone', { viewport: { width: 390, height: 760 }, hasTouch: true, ...(which === 'webkit' && { userAgent: playwright.devices['iPhone 15'].userAgent, isMobile: true }) });
  await phone.goto(BASE + execFileSync('scripts/invite.sh', { encoding: 'utf8' }).match(/\/invite\/#\S+/)[0]);
  await phone.getByRole('heading', { name: 'Добро пожаловать' }).waitFor();
  check(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'приглашение не помещается в телефон');
  await shot(phone, 'phone');
  console.log(`ok   ${which}: приглашение на телефоне`);
  check(!trouble.length, `ошибки на странице:\n${trouble.join('\n')}`);
  if (away.length) console.log(`     просились наружу: ${[...new Set(away)].join(', ')}`);
} catch (error) {
  console.error('FAIL', which, error.message, trouble.join('\n'));
  for (const [name, page] of Object.entries(pages)) await shot(page, `fail-${name}`).catch(() => {});
  process.exitCode = 1;
} finally { await browser.close(); await api.dispose(); }
