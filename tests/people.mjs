// Разделы странички «Люди в чате» и «Всё ли работает»: на настоящем Synapse. Снимки – tests/results/page-people*.png, page-state*.png.
import { createHmac } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { chromium, request } from 'playwright';
import { sign, TELEGRAM } from './miniapp.mjs';

const PAGE = 'https://chat-admin.test:8443', tag = Date.now().toString(36), ANNA = `anna-p-${tag}`, OLEG = `oleg-p-${tag}`;
const check = (ok, text) => { if (!ok) throw new Error(text); };
const compose = (...args) => execFileSync('docker', ['compose', ...args], { encoding: 'utf8', maxBuffer: 1e8 });
const chat = await request.newContext({ baseURL: 'https://127.0.0.1:8443', ignoreHTTPSErrors: true, extraHTTPHeaders: { Host: 'chat.test:8443' } });
const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP *.test 127.0.0.1', '--ignore-certificate-errors'] });
const context = await browser.newContext({ ignoreHTTPSErrors: true, locale: 'ru-RU', viewport: { width: 390, height: 760 }, deviceScaleFactor: 2 });
const page = await context.newPage(), trouble = [];
page.setDefaultTimeout(20000);
page.on('pageerror', (e) => trouble.push(String(e)));
await page.addInitScript((value) => { window.__tg = value; }, { initData: sign() });
await page.route('https://telegram.org/**', (route) => route.fulfill({ contentType: 'text/javascript', body: TELEGRAM }));

const press = (name) => page.getByRole('button', { name, exact: true }).click();
const heading = (name) => page.getByRole('heading', { name, exact: typeof name === 'string' }).waitFor();
const back = () => page.evaluate(() => Telegram.WebApp.back());
const shot = async (name) => { await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(400); await page.locator('svg:not([data-moving])').waitFor(); await page.screenshot({ path: `tests/results/page-${name}.png` }); };
const login = async (user, password, device) => {
  const r = await chat.post('/_matrix/client/v3/login', { data: { type: 'm.login.password', identifier: { type: 'm.id.user', user }, password, initial_device_display_name: device } });
  return { status: r.status(), ...(await r.json()) };
};
const alive = async (token) => (await chat.get('/_matrix/client/v3/account/whoami', { headers: { Authorization: `Bearer ${token}` } })).status() === 200;

async function people() {
  for (const user of [ANNA, OLEG]) execFileSync('scripts/add-user.sh', [user, `test-pass-${user}`]);
  const phone = await login(ANNA, `test-pass-${ANNA}`, 'Телефон'), laptop = await login(ANNA, `test-pass-${ANNA}`, 'Ноутбук');
  const oleg = await login(OLEG, `test-pass-${OLEG}`, 'Телефон Олега');
  await chat.put(`/_matrix/client/v3/profile/${phone.user_id}/displayname`, { data: { displayname: 'Анна' }, headers: { Authorization: `Bearer ${phone.access_token}` } });
  // Третье устройство, без названия, завёл сам add-user.sh.
  check(await alive(phone.access_token) && await alive(laptop.access_token), 'Анна не вошла');

  await page.goto(PAGE);
  await press('Люди в чате');
  await heading(/^Люди в чате: \d+$/);
  const names = (await page.locator('button.row').allTextContents()).join('|');
  check(names.includes('Анна') && names.includes(OLEG) && !/lk-jwt|livekit|rtc/i.test(names), `список: ${names}`);
  const anna = async () => { await page.locator('button.row', { hasText: 'Анна' }).last().click(); await page.getByText(`Имя для входа: ${ANNA}`).waitFor(); };
  await anna();
  check(await page.locator('li').count() === 3, 'не три устройства');

  // «Назад» в Telegram ведёт на экран выше, а не сразу домой. Передумать можно.
  await press('Новый пароль');
  await heading('Придумать новый пароль?');
  await back();
  await page.getByText(`Имя для входа: ${ANNA}`).waitFor();
  await back();
  await heading(/^Люди в чате/);
  await anna();

  await press('Отключить Телефон');
  await heading('Отключить «Телефон»?');
  check(await alive(phone.access_token), 'отключили без вопроса');
  await press('Отключить');
  await heading('Устройство отключено');
  check(!await alive(phone.access_token) && await alive(laptop.access_token), 'отключилось не то устройство');
  await press('Готово');
  await page.getByText('Ноутбук').waitFor();
  check(await page.locator('li').count() === 2, 'отключённое осталось в списке');

  await press('Новый пароль');
  await press('Придумать пароль');
  await heading('Новый пароль');
  const password = await page.locator('output').textContent();
  check(/^\d{4}(-\d{4}){3}$/.test(password), 'пароль не того вида');
  check((await login(ANNA, `test-pass-${ANNA}`)).status === 403 && (await login(ANNA, password, 'Новый телефон')).status === 200, 'пароль не сменился');
  check(await alive(laptop.access_token), 'новый пароль выгнал из чата');
  await press('Готово');
  check(!(await page.content()).includes(password), 'пароль остался на страничке');

  await press('Ко всем людям');
  await page.locator('button.row', { hasText: OLEG }).click();
  await press('Закрыть аккаунт');
  await heading('Закрыть аккаунт навсегда?');
  await press('Не надо');
  check(await alive(oleg.access_token), 'закрыли без вопроса');
  await press('Закрыть аккаунт');
  await press('Закрыть навсегда');
  await heading('Аккаунт закрыт');
  check(!await alive(oleg.access_token) && (await login(OLEG, `test-pass-${OLEG}`)).status === 403, 'аккаунт работает');
  await press('Готово');
  await heading(/^Люди в чате/);
  check(!(await page.locator('button.row').allTextContents()).join().includes(OLEG), 'закрытый в списке');

  // Путь к действиям закрыт ключом и не виден снаружи; служебный аккаунт звонков не тронуть.
  const inside = (code) => execFileSync('docker', ['compose', 'exec', '-T', 'admin-bot', 'python', '-c', `import sys; sys.path.insert(0, "/app")
import json, urllib.request, urllib.error
import api
config = json.load(open("/config/bot.json"))
def ask(key, user, path="http://router:8081/account"):
    try: return urllib.request.build_opener(urllib.request.ProxyHandler({})).open(urllib.request.Request(path, json.dumps({"user": user, "action": "close"}).encode(), {"X-Family-Key": key})).status
    except urllib.error.HTTPError as e: return e.code
${code}`], { encoding: 'utf8' }).trim();
  const answers = inside(`print(ask("x", "@${ANNA}:forget-me-not"), ask("", "@${ANNA}:forget-me-not"), ask(config["accounts_key"], "@${OLEG}:forget-me-not"), ask(config["accounts_key"], "@x:other"), ask(config["accounts_key"], "@${ANNA}:forget-me-not", "http://router:8081/_synapse/admin/v1/users"))`);
  check(answers === '403 403 404 404 404', `ключ и чужие имена: ${answers}`);
  for (const path of ['/_family/account', '/account']) {
    const r = await chat.post(path, { data: { user: `@${ANNA}:forget-me-not`, action: 'close' } });
    check(!r.ok() && !(await r.text()).includes('errcode'), `${path} виден снаружи: ${r.status()}`);
  }
  check(await alive(laptop.access_token), 'аккаунт закрыли снаружи');
  const log = compose('logs', '--no-log-prefix', 'admin-bot', 'router');
  check(!log.includes(tag) && !log.includes(password) && !compose('logs', 'synapse').includes(password), 'имя или пароль в журнале');
  console.log('ok   люди: список, отключить устройство, новый пароль, закрыть аккаунт, «Назад», ключ; служебных не видно');
}

async function state() {
  await page.goto(PAGE);
  await press('Всё ли работает');
  await heading(/Всё работает|Нужно посмотреть/);
  const row = (name) => page.locator('li', { hasText: name });
  for (const name of ['Сообщения', 'Чат в браузере', 'Звонки', 'Вход в звонок']) check((await row(name).textContent()).includes('Работает'), `${name}: ${await row(name).textContent()}`);
  check(/Свободно \d+ ГБ из \d+ ГБ/.test(await row('Место').textContent()), await row('Место').textContent());

  // LiveKit замирает на 8 секунд: раньше первые звонки после этого получали отказ (#20). router повторяет сам.
  const secret = readFileSync(`${process.env.BUSY_CHAT_DATA_DIR}/config/livekit/livekit.yaml`, 'utf8').match(/lk-jwt-service: "(\w+)"/)[1];
  const part = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const head = `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ iss: 'lk-jwt-service', nbf: 0, exp: Math.floor(Date.now() / 1000) + 600, video: { roomCreate: true } })}`;
  const token = `${head}.${createHmac('sha256', secret).update(head).digest('base64url')}`;
  const room = (i) => chat.post('/livekit/sfu/twirp/livekit.RoomService/CreateRoom', { data: { name: `freeze-${tag}-${i}`, empty_timeout: 5 }, headers: { Authorization: `Bearer ${token}` } }).then((r) => r.status());
  compose('pause', 'livekit');
  let calls;
  try {
    await press('Проверить ещё раз');
    await row('Звонки').getByText('Не отвечает').waitFor();
    await heading('Нужно посмотреть');
    await shot('state-bad');
    await page.waitForTimeout(5000);
    calls = Array.from({ length: 40 }, (_, i) => room(i));
    await page.waitForTimeout(500);
  } finally { compose('unpause', 'livekit'); }
  const answers = await Promise.all(calls);
  check(answers.every((s) => s === 200), `после замирания: ${answers}`);
  await press('Проверить ещё раз');
  await row('Звонки').getByText('Работает').waitFor();
  // Выпуск мог поднять LiveKit позже router: звонки обязаны заработать сразу, а не через полминуты.
  compose('stop', 'livekit');
  check(await room('stopped') >= 500, 'LiveKit остановлен, а отвечает');
  await page.waitForTimeout(3000);
  compose('start', 'livekit');
  for (let i = 0; await room(`start-${i}`) !== 200; i++) { check(i < 24, 'после запуска LiveKit звонков нет 12 секунд'); await page.waitForTimeout(500); }
  console.log('ok   состояние: части чата, место; LiveKit замер – видно, ожил – все 40 звонков начались');
}

async function looks() {   // выдуманные люди: для README и глазами
  const now = Math.floor(Date.now() / 1000), day = 86400;
  await page.route('**/api/people', (r) => r.fulfill({ json: { people: [
    { name: 'anna', shown: 'Анна', created: now, devices: [{ id: 'A', name: 'Element X Android', seen: 1798192800 }, { id: 'B', name: 'Чат в браузере', seen: 1798106400 }] },
    { name: 'boris', shown: 'Борис', created: now, devices: [{ id: 'C', name: 'Element X Android', seen: 1798185600 }] },
    { name: 'galina', shown: 'Галина Константинопольская-Преображенская', created: now, devices: [] }] } }));
  await page.route('**/api/state', (r) => r.fulfill({ json: { parts: { chat: true, web: true, calls: true, passes: true }, now,
    backup: { time: now - day / 2, bytes: 42000 }, disk: { free: 61e9, total: 80e9 } } }));
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 760 });
    for (const [name, open] of [['people', () => press('Люди в чате')], ['person', () => page.locator('button.row').first().click()], ['ask', () => press('Закрыть аккаунт')], ['state', async () => { await page.goto(PAGE); await press('Всё ли работает'); await heading('Всё работает'); }]]) {
      if (name === 'people') await page.goto(PAGE);
      await open();
      await page.waitForTimeout(500);
      const wide = await page.evaluate(() => Math.max(document.documentElement.scrollWidth, ...[...document.querySelectorAll('button, h2, p, li')].map((n) => n.getBoundingClientRect().right)));
      check(wide <= width, `${name} не помещается в ${width}: ${wide}`);
      if (width === 390) await shot(name);
    }
  }
  console.log('ok   вид разделов, 390 и 320 px');
}

try {
  await people(); await state(); await looks();
  check(!trouble.length, trouble.join('\n'));
} catch (error) {
  console.error('FAIL', error.message, trouble.join('\n'));
  await page.screenshot({ path: 'tests/results/page-fail-people.png' }).catch(() => {});
  console.error(compose('logs', '--tail', '25', 'admin-bot', 'synapse'));
  process.exitCode = 1;
} finally { await browser.close(); await chat.dispose(); }
