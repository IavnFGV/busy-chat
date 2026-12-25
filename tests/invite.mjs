// Приглашение ссылкой: путь новичка с телефона и с компьютера, негодные ссылки, предпросмотр, отказы без кода, подбор.
// Снимки – в tests/results/invite-*.png.
import { execFileSync, spawnSync } from 'node:child_process';
import { chromium, devices, request } from 'playwright';
import { mkdirSync } from 'node:fs';

const BASE = 'https://chat.test:8443', SHOTS = 'tests/results';
mkdirSync(SHOTS, { recursive: true });
const tag = Date.now().toString(36), VERA = `vera-${tag}`, OLEG = `oleg-${tag}`;
const password = (user) => `Long-pass-${user}`;
const check = (ok, text) => { if (!ok) throw new Error(text); };
const api = await request.newContext({ baseURL: 'https://127.0.0.1:8443', ignoreHTTPSErrors: true });
const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP chat.test 127.0.0.1', '--ignore-certificate-errors'] });
const pages = {}, trouble = [], requests = [];

const invite = (...args) => execFileSync('scripts/invite.sh', args, { encoding: 'utf8' });
const newLink = (...args) => {
  const text = invite(...args), [, link, code, end] = text.match(/^(https:\/\/chat\.test:8443\/invite\/#(\d{4}(?:-\d{4}){3})-(\d{10}))$/m) ?? [];
  check(link, `текст приглашения:\n${text}`);
  return { text, link, code, end };
};
const row = ({ code }) => invite('list').split('\n').find((l) => l.startsWith(code)) ?? '';
const post = (path, data, token) => api.post(`/_matrix/client/v3/${path}`, { data, headers: token ? { Authorization: `Bearer ${token}` } : {} });

// Регистрация в обход страницы, как это делал бы чужой.
async function refused(what, code) {
  const body = { username: `nobody-${tag}`, password: password('nobody') };
  const { session } = await (await post('register', body)).json();
  const r = await post('register', { ...body, auth: { type: 'm.login.registration_token', token: code, session } }), out = await r.json();
  check(r.status() === 401 && out.errcode === 'M_UNAUTHORIZED' && !out.completed?.length, `${what}: ${r.status()} ${JSON.stringify(out)}`);
}

async function open(name, url, options = {}) {
  const context = await browser.newContext({ ignoreHTTPSErrors: true, locale: 'ru-RU', viewport: { width: 1280, height: 900 }, ...options });
  const page = pages[name] = await context.newPage();
  page.setDefaultTimeout(30000);
  page.on('request', (r) => { requests.push(r.url()); if (page.url().includes('/invite/') && !r.url().startsWith(BASE) && !/^(blob|data):/.test(r.url())) trouble.push(`запрос наружу: ${r.url()}`); });
  page.on('console', (m) => { if (/Content Security Policy/.test(m.text())) trouble.push(m.text()); });
  page.on('pageerror', (e) => { if (page.url().includes('/invite/')) trouble.push(String(e)); });
  await page.goto(url);
  return page;
}
const shot = async (page, name) => {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1400);   // цветок раскрылся
  await page.screenshot({ path: `${SHOTS}/invite-${name}.png`, fullPage: true });
};
const title = (page, name) => page.getByRole('heading', { name }).waitFor();
const create = (page) => page.getByRole('button', { name: 'Создать аккаунт' }).click();
async function form(page, user, shown) {
  if (shown) await page.getByLabel('Как вас зовут').fill(shown);
  await page.getByLabel('Имя для входа').fill(user);
  await page.getByLabel('Пароль', { exact: true }).fill(password(user));
}
// Что осталось в браузере: ни пароля, ни кода быть не должно.
const stored = (page) => page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.cookie, location.href]));

const { userAgent, viewport, deviceScaleFactor, isMobile, hasTouch } = devices['Pixel 7'];
const phoneLook = { userAgent, viewport, deviceScaleFactor, isMobile, hasTouch };

async function phonePath(link) {
  const phone = await open('phone', link.link, phoneLook);
  await title(phone, 'Добро пожаловать');
  const until = await phone.locator('#until').textContent();
  check(/^Ссылка действует до \d+ \S+, \d\d:\d\d\.$/.test(until), until);
  check(!(await phone.locator('body').innerText()).includes(link.code), 'код виден на странице');
  await shot(phone, 'phone-form');
  await form(phone, 'Вера');
  await phone.getByText('только латинские буквы').waitFor();
  await phone.getByLabel('Имя для входа').fill('pavel');
  await phone.getByLabel('Пароль', { exact: true }).fill('123');
  await phone.getByText('имя уже занято').waitFor();
  await create(phone);
  await phone.getByText('Пароль слишком короткий').waitFor();
  await shot(phone, 'phone-errors');
  await phone.reload();   // перезагрузка на середине ссылку не портит
  await title(phone, 'Добро пожаловать');
  await form(phone, VERA, 'Вера');
  let lost = 0;   // аккаунт создан, а ответ до телефона не дошёл
  await phone.route('**/v3/register', async (route) => {
    const body = route.request().postDataJSON();
    if (lost || !body.auth?.token) return route.continue();
    lost = (await post('register', body)).status();
    await route.abort();
  });
  await create(phone);
  await phone.getByText('Нет связи').waitFor();
  check(lost === 200, `создание аккаунта: ${lost}`);
  await create(phone);
  await title(phone, `Готово, ${VERA}`);
  check(await phone.locator('#server').textContent() === 'chat.test:8443', 'адрес сервера');
  check(await phone.getByRole('link', { name: 'Google Play' }).isVisible() && !await phone.getByRole('link', { name: 'App Store' }).isVisible(), 'магазин не тот');
  await phone.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await phone.getByRole('button', { name: 'Скопировать' }).tap();
  await phone.getByRole('button', { name: 'Скопировано' }).waitFor();
  check(await phone.evaluate(() => navigator.clipboard.readText()) === 'chat.test:8443', 'адрес не скопирован');
  await shot(phone, 'phone-done');
  const left = await stored(phone);
  check(!left.includes(link.code) && !left.includes(password(VERA)) && !left.includes('mx_'), `в браузере осталось: ${left}`);
  await phone.reload();
  await title(phone, 'Готово');
  await phone.goto('about:blank');
  await phone.goto(link.link);   // открыли ту же ссылку ещё раз
  await title(phone, 'Ссылка больше не действует');

  // То же, что сделает Element X: вход по паролю. Ключей в браузере нет, подтверждать личность нечем и не нужно.
  const login = await (await post('login', { type: 'm.login.password', identifier: { type: 'm.id.user', user: VERA }, password: password(VERA) })).json();
  check(login.user_id === `@${VERA}:forget-me-not`, `вход после регистрации: ${JSON.stringify(login)}`);
  const auth = { headers: { Authorization: `Bearer ${login.access_token}` } };
  const { devices: list } = await (await api.get('/_matrix/client/v3/devices', auth)).json();
  check(list.length === 1, 'страница оставила после себя открытый вход');
  const keys = await (await post('keys/query', { device_keys: { [login.user_id]: [] } }, login.access_token)).json();
  check(!keys.master_keys?.[login.user_id], 'регистрация завела ключи в браузере: Element X попросит подтверждение');
  check((await (await api.get(`/_matrix/client/v3/profile/${login.user_id}/displayname`, auth)).json()).displayname === 'Вера', 'имя в чате не записано');
  await post('logout', {}, login.access_token);
  await phone.goto(BASE);
  await phone.locator('input[name=username]').fill(VERA);
  await phone.locator('input[name=password]').fill(password(VERA));
  await phone.getByRole('button', { name: 'Войти' }).tap();
  await phone.locator('.mx_MatrixChat').waitFor();
  console.log('ok   телефон: ссылка, форма, ошибки, обрыв связи, перезагрузка, что дальше, вход по паролю');
}

async function deskPath(link) {
  const desk = await open('desk', link.link);
  await title(desk, 'Добро пожаловать');
  await form(desk, OLEG);
  await shot(desk, 'desk-form');
  await create(desk);
  await desk.locator('.mx_MatrixChat').waitFor();
  await desk.getByRole('button', { name: 'Создать ключ восстановления' }).waitFor();
  await shot(desk, 'desk-in');
  const left = await stored(desk);
  check(!left.includes(link.code) && !left.includes(password(OLEG)) && !left.includes('loginToken'), 'в браузере остались код или пароль');
  await desk.goBack().catch(() => {});   // «Назад» не возвращает к форме и не ломает вход
  check(!await desk.getByRole('button', { name: 'Создать аккаунт' }).isVisible(), '«Назад» вернуло форму');
  await desk.goto(BASE);
  await desk.locator('.mx_MatrixChat').waitFor();
  console.log('ok   компьютер: ссылка, форма, сразу в чате, перезагрузка и «Назад»');
}

async function badLinks(used) {
  const old = newLink(), closed = newLink();
  execFileSync('docker', ['compose', 'exec', '-T', 'postgres', 'psql', '-h', '127.0.0.1', '-U', 'synapse', '-qc',
    `UPDATE registration_tokens SET expiry_time = 1000 WHERE token = '${old.code}'`]);
  invite('off', closed.link);
  check(row(closed).endsWith('| закрыт'), `закрытый код в списке: ${row(closed)}`);
  await refused('истёкший код', old.code);
  await refused('закрытый код', closed.code);
  await refused('выдуманный код', '0000-0000-0000-0000');
  const page = await open('bad', `${BASE}/#/login`, { colorScheme: 'dark', ...phoneLook });
  await page.getByRole('button', { name: 'Создать учётную запись' }).tap();
  await title(page, 'Нужно приглашение');
  await shot(page, 'phone-no-link');
  await page.goBack();
  await page.locator('input[name=username]').waitFor();
  await page.goto(`${BASE}/invite/`);
  for (const [link, words] of [
    [`${BASE}/invite/#${old.code}-1000000000`, 'Срок ссылки вышел'], [closed.link, 'Ссылка больше не действует'],
    [used.link, 'Ссылка больше не действует'], [`${BASE}/invite/#1234-56`, 'Ссылка повреждена'], [`${BASE}/invite/#%E0%A4%A`, 'Ссылка повреждена'],
  ]) {
    await page.goto(link);   // меняется только часть после «#»: страница та же, как у человека с открытой вкладкой
    await title(page, words);
    check(await page.getByText('опросите новую ссылку').isVisible() && !await page.locator('form').isVisible(), `${words}: нет объяснения или видна форма`);
  }
  const good = newLink();
  await page.goto(good.link);
  await title(page, 'Добро пожаловать');
  await shot(page, 'phone-dark');
  // Ссылку отключили, пока человек заполнял форму.
  await form(page, `nobody-${tag}`);
  invite('off', good.code);
  await create(page);
  await title(page, 'Ссылка больше не действует');
  await shot(page, 'phone-closed');
  console.log('ok   просроченная, закрытая, использованная, испорченная ссылка и вход без приглашения');
}

try {
  const phoneLink = newLink(), deskLink = newLink(), family = newLink('5', '7');
  const hours = (link) => (link.end - Date.now() / 1000) / 3600;
  check(Math.abs(hours(phoneLink) - 24) < .05 && phoneLink.text.includes('на 1 человека, действует сутки'), `не сутки: ${phoneLink.text}`);
  check(Math.abs(hours(family) - 168) < .05 && family.text.includes('на 5 человек, действует 7 дней'), `не неделя: ${family.text}`);
  check(row(family).endsWith('| 0 из 5 | осталось 7 дней | действует'), `новый код в списке: ${row(family)}`);
  check((await post('register?kind=guest', {})).status() === 403, 'гость вошёл без кода');
  for (const args of [['0'], ['5', '7d'], ['1; DROP TABLE users'], ['1', '2', '3'], ['off', "x' OR '1'='1"], ['off', '9999-9999-9999-9999'], ['off'], ['lst']]) {
    check(spawnSync('scripts/invite.sh', args).status > 0, `invite.sh принял ${args.join(' ')}`);
  }
  // Предпросмотр: мессенджер скачивает страницу без части после «#», а кто-то и открывает её в браузере.
  for (const agent of ['TelegramBot (like TwitterBot)', 'WhatsApp/2.23']) {
    const r = await api.get('/invite/', { headers: { 'User-Agent': agent, Host: 'chat.test:8443' } }), html = await r.text();
    check(r.ok() && html.includes('Приглашение в семейный чат Forget-me-not') && html.includes(`${BASE}/vector-icons/512.png`), 'нет предпросмотра');
    check(/default-src 'none'/.test(r.headers()['content-security-policy']) && !/unsafe/.test(r.headers()['content-security-policy']), 'нет строгой CSP');
  }
  await Promise.all([0, 1].map(async (i) => { const p = await open(`preview${i}`, phoneLink.link); await title(p, 'Добро пожаловать'); await p.context().close(); delete pages[`preview${i}`]; }));
  check(row(phoneLink).includes('| 0 из 1 |') && row(phoneLink).endsWith('| действует'), `предпросмотр израсходовал ссылку: ${row(phoneLink)}`);
  console.log('ok   сутки и неделя, отказ без кода, предпросмотр ссылку не расходует');

  await Promise.all([phonePath(phoneLink), deskPath(deskLink)]);
  check(row(phoneLink).endsWith('| использован') && row(phoneLink).includes('1 из 1'), `использованный код: ${row(phoneLink)}`);
  await refused('второй по ссылке на одного', phoneLink.code);
  await badLinks(phoneLink);

  const codes = [phoneLink, deskLink].map((l) => l.code);
  check(!requests.some((url) => codes.some((c) => url.includes(c)) || /Long-pass/.test(url)), 'код или пароль попал в адрес запроса');
  const log = execFileSync('docker', ['compose', 'logs', '--no-log-prefix', 'router', 'synapse', 'web'], { encoding: 'utf8', maxBuffer: 1e8 });
  check(!/\d{4}-\d{4}-\d{4}-\d{4}/.test(log) && !log.includes('Long-pass'), 'код или пароль попал в журнал');
  check(!trouble.length, trouble.join('\n'));
  console.log('ok   кода и пароля нет в адресах, журналах и браузере, наружу страница не ходит');

  // Последним: после этого регистрация с этого адреса на минуту закрыта.
  let last;
  for (let i = 0; i < 80 && last?.status() !== 429; i++) last = await post('register', { auth: { type: 'm.login.registration_token', token: `${i}`, session: 'x' } });
  check(last.status() === 429 && (await last.json()).errcode === 'M_LIMIT_EXCEEDED', `подбор не остановлен: ${last.status()}`);
  for (const path of ['/_matrix/client/v1/register/m.login.registration_token/validity?token=1', '/invite/check']) {
    check((await api.get(path)).status() === 429, `проверка кода не ограничена: ${path}`);
  }
  // Раз в три секунды одна попытка освобождается, а страница может открываться дольше: подбор продолжается и в это время.
  let guessing = true;
  const guess = (async () => { while (guessing) { await api.get('/invite/check'); await new Promise((r) => setTimeout(r, 100)); } })();
  const slow = await open('slow', family.link);
  await title(slow, 'Не получилось проверить ссылку').finally(() => { guessing = false; });
  await guess;
  await slow.getByRole('button', { name: 'Попробовать ещё раз' }).waitFor();
  console.log('ok   подбор кода остановлен');
} catch (error) {
  console.error('FAIL', error.message, trouble.join('\n'));
  for (const [name, page] of Object.entries(pages)) await page.screenshot({ path: `${SHOTS}/invite-fail-${name}.png` }).catch(() => {});
  process.exitCode = 1;
} finally {
  await browser.close();
  await api.dispose();
}
