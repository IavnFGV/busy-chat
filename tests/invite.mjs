// Приглашение по коду: путь новичка с телефона и с компьютера, отказы без кода и с негодным кодом, предел людей, off, подбор.
// Снимки – в tests/results/invite-*.png.
import { execFileSync, spawnSync } from 'node:child_process';
import { chromium, devices, request } from 'playwright';
import { mkdirSync } from 'node:fs';

const BASE = 'https://chat.test:8443', SHOTS = 'tests/results', BAD = 'Код не подошёл';
mkdirSync(SHOTS, { recursive: true });
const tag = Date.now().toString(36), VERA = `vera-${tag}`, OLEG = `oleg-${tag}`;
const password = (user) => `Long-pass-${user}`;   // Element Web не пропускает слабые пароли
const check = (ok, text) => { if (!ok) throw new Error(text); };
const api = await request.newContext({ baseURL: 'https://127.0.0.1:8443', ignoreHTTPSErrors: true });
const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP chat.test 127.0.0.1', '--ignore-certificate-errors'] });
const pages = {};

const invite = (...args) => execFileSync('scripts/invite.sh', args, { encoding: 'utf8' });
const newCode = (...args) => {
  const text = invite(...args), code = text.match(/дефисами: (\d{4}(?:-\d{4}){3})$/m)?.[1];
  check(code && text.includes(`${BASE}/#/register`) && text.includes('Введите сервер: chat.test:8443'), `текст приглашения:\n${text}`);
  return code;
};
const row = (code) => invite('list').split('\n').find((l) => l.startsWith(code)) ?? '';
const post = (path, data, token) => api.post(`/_matrix/client/v3/${path}`, { data, headers: token ? { Authorization: `Bearer ${token}` } : {} });

// Регистрация в обход экрана, как это делал бы чужой.
async function direct(user, code) {
  const body = { username: user, password: password(user) };
  const { session } = await (await post('register', body)).json();
  return post('register', { ...body, auth: { type: 'm.login.registration_token', token: code, session } });
}
async function refused(what, code) {
  const r = await direct(`nobody-${tag}`, code), out = await r.json();
  check(r.status() === 401 && out.error?.startsWith(BAD) && !out.completed?.length, `${what}: ${r.status()} ${JSON.stringify(out)}`);
}

async function open(name, path, options = {}) {
  const context = await browser.newContext({ ignoreHTTPSErrors: true, locale: 'ru-RU', viewport: { width: 1280, height: 800 }, ...options });
  const page = pages[name] = await context.newPage();
  page.setDefaultTimeout(30000);
  await page.goto(BASE + path);
  return page;
}
const shot = async (page, name) => { await page.evaluate(() => document.fonts.ready); await page.screenshot({ path: `${SHOTS}/invite-${name}.png` }); };
async function form(page, user) {
  await page.locator('#mx_RegistrationForm_username').fill(user);
  await page.locator('#mx_RegistrationForm_password').fill(password(user));
  await page.locator('#mx_RegistrationForm_passwordConfirm').fill(password(user));
}
const submit = (page) => page.getByRole('button', { name: 'Зарегистрироваться' }).click();
async function enterCode(page, code) {
  await page.getByLabel('Код из приглашения').fill(code);
  await page.getByRole('button', { name: 'Продолжить' }).click();
}

try {
  const code = newCode('2', '1');
  await refused('выдуманный код', '0000-0000-0000-0000');
  const old = newCode();
  check(/ \| 0 из 5 \| по [\d.]+ \| действует$/.test(row(old)), `новый код в списке: ${row(old)}`);
  execFileSync('docker', ['compose', 'exec', '-T', 'postgres', 'psql', '-h', '127.0.0.1', '-U', 'synapse', '-qc',
    `UPDATE registration_tokens SET expiry_time = 1000 WHERE token = '${old}'`]);
  await refused('истёкший код', old);
  check((await post('register?kind=guest', {})).status() === 403, 'гость вошёл без кода');
  for (const args of [['0'], ['5', '7d'], ['1; DROP TABLE users'], ['1', '2', '3'], ['off', "x' OR '1'='1"], ['off', '9999-9999-9999-9999'], ['off'], ['lst']]) {
    check(spawnSync('scripts/invite.sh', args).status > 0, `invite.sh принял ${args.join(' ')}`);
  }
  console.log('ok   без кода, с выдуманным и истёкшим кодом – отказ');

  // Телефон: с главной страницы, как сделает человек, у которого есть только адрес.
  const { userAgent, viewport, deviceScaleFactor, isMobile, hasTouch } = devices['Pixel 7'];
  const phoneLook = { userAgent, viewport, deviceScaleFactor, isMobile, hasTouch };
  const phone = await open('phone', '', phoneLook);
  await phone.getByRole('button', { name: 'Создать учётную запись' }).tap();
  await phone.getByRole('heading', { name: 'Новая учётная запись' }).waitFor();
  await phone.locator('#mx_RegistrationForm_username').fill('Вера');
  await phone.getByText('Потом имя не изменить').waitFor();
  await shot(phone, 'phone-name');
  await form(phone, VERA);
  await phone.getByText('Потом имя не изменить').waitFor({ state: 'hidden' });
  await shot(phone, 'phone-form');
  await submit(phone);
  await phone.getByText('Введите код из приглашения').waitFor();
  await enterCode(phone, '1111-2222-3333-4444');
  await phone.getByText(BAD).waitFor();
  await shot(phone, 'phone-bad-code');
  await enterCode(phone, code);
  await phone.getByRole('heading', { name: 'Теперь откройте приложение Element X' }).waitFor();
  await shot(phone, 'phone-done');
  console.log('ok   телефон: «Создать учётную запись», имя, пароль, негодный код, верный код');

  // То же, что сделает Element X: вход по паролю. Ключей в браузере нет, подтверждать личность нечем и не нужно.
  const login = await (await post('login', { type: 'm.login.password', identifier: { type: 'm.id.user', user: VERA }, password: password(VERA) })).json();
  check(login.user_id === `@${VERA}:forget-me-not`, `вход после регистрации: ${JSON.stringify(login)}`);
  const keys = await (await post('keys/query', { device_keys: { [login.user_id]: [] } }, login.access_token)).json();
  check(!keys.master_keys?.[login.user_id], 'регистрация с телефона завела ключи в браузере: Element X попросит подтверждение');
  await post('logout', {}, login.access_token);
  await phone.goto('about:blank');
  await phone.goto(BASE);
  await phone.locator('input[name=username]').fill(VERA);
  await phone.locator('input[name=password]').fill(password(VERA));
  await phone.getByRole('button', { name: 'Войти' }).tap();
  await phone.locator('.mx_MatrixChat').waitFor();
  console.log('ok   вход по паролю: как в Element X и в браузере телефона');

  // Компьютер: по ссылке из приглашения, после кода человек сразу в чате.
  const desk = await open('desk', '/#/register');
  await form(desk, OLEG);
  await shot(desk, 'desk-form');
  await submit(desk);
  await desk.getByText('Введите код из приглашения').waitFor();
  await shot(desk, 'desk-code');
  await enterCode(desk, code);
  await desk.locator('.mx_MatrixChat').waitFor();
  await desk.getByRole('button', { name: 'Создать ключ восстановления' }).waitFor();
  await shot(desk, 'desk-in');
  console.log('ok   компьютер: ссылка из приглашения, код, сразу в чате');

  check(/ \| 2 из 2 \| .* \| использован$/.test(row(code)), `код на двоих в списке: ${row(code)}`);
  await refused('третий по коду на двоих', code);
  const closed = newCode('3');
  invite('off', closed.replaceAll('-', ''));
  check(row(closed).endsWith('| закрыт'), `закрытый код в списке: ${row(closed)}`);
  await refused('закрытый код', closed);
  console.log('ok   третий по коду на двоих и закрытый код – отказ');

  // Последним: после этого регистрация с этого адреса на минуту закрыта.
  let last;
  for (let i = 0; i < 80 && last?.status() !== 429; i++) last = await post('register', { auth: { type: 'm.login.registration_token', token: `${i}`, session: 'x' } });
  check(last.status() === 429 && (await last.json()).errcode === 'M_LIMIT_EXCEEDED', `подбор не остановлен: ${last.status()}`);
  check((await api.get('/_matrix/client/v1/register/m.login.registration_token/validity?token=1')).status() === 429, 'проверка кода не ограничена');
  console.log('ok   подбор кода остановлен');
} catch (error) {
  console.error('FAIL', error.message);
  for (const [name, page] of Object.entries(pages)) await page.screenshot({ path: `${SHOTS}/invite-fail-${name}.png` }).catch(() => {});
  process.exitCode = 1;
} finally {
  await browser.close();
  await api.dispose();
}
