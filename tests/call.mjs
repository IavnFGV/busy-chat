// Два браузера входят в веб-версию, обмениваются зашифрованным сообщением и созваниваются.
// SECOND=firefox – второй сидит в Firefox. Камеры и микрофоны поддельные, остальное настоящее: Element Web, пропуск, LiveKit, WebRTC.
import { execFileSync } from 'node:child_process';
import { chromium, request } from 'playwright';
import { mkdirSync } from 'node:fs';
import { launch } from './launch.mjs';

const BASE = 'https://chat.test:8443';
const SHOTS = 'tests/results';
mkdirSync(SHOTS, { recursive: true });
const browser = await chromium.launch({ args: [
  '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream',
  '--host-resolver-rules=MAP chat.test 127.0.0.1', '--ignore-certificate-errors',
] });
const second = process.env.SECOND ? (await launch(process.env.SECOND, { calls: true })).browser : browser;
const pages = {};
// Каждый раз новые люди: у прежних уже есть ключи шифрования, и вход просит их подтвердить.
const tag = Date.now().toString(36);
const [PAVEL, MARIA] = [`pavel-${tag}`, `maria-${tag}`];

async function prepare() {
  const api = await request.newContext({ baseURL: 'https://127.0.0.1:8443', ignoreHTTPSErrors: true });
  const post = async (path, data, token) => {
    const r = await api.post(`/_matrix/client/v3/${path}`, { data, headers: token ? { Authorization: `Bearer ${token}` } : {} });
    if (!r.ok()) throw new Error(`${path}: ${r.status()} ${await r.text()}`);
    return r.json();
  };
  const tokens = {};
  for (const user of [PAVEL, MARIA]) {
    execFileSync('scripts/add-user.sh', [user, `test-pass-${user}`]);
    tokens[user] = (await post('login', { type: 'm.login.password', identifier: { type: 'm.id.user', user }, password: `test-pass-${user}` })).access_token;
  }
  const { room_id } = await post('createRoom', { preset: 'trusted_private_chat', is_direct: true,
    invite: [`@${MARIA}:forget-me-not`] }, tokens[PAVEL]);
  await post(`join/${room_id}`, {}, tokens[MARIA]);
  // Эти входы без ключей шифрования: выходим, чтобы не мешали.
  for (const user of [PAVEL, MARIA]) await post('logout', {}, tokens[user]);
  await api.dispose();
  return room_id;
}

async function enter(user, room, where = browser) {
  const context = await where.newContext({
    ignoreHTTPSErrors: true, locale: 'en-US', viewport: { width: 1280, height: 800 },
    ...(where.browserType().name() === 'chromium' && { permissions: ['camera', 'microphone'] }),
  });
  // Запоминаем соединения WebRTC, чтобы потом спросить, идёт ли видео.
  await context.addInitScript(() => {
    const Native = window.RTCPeerConnection;
    window.__pcs = [];
    window.RTCPeerConnection = class extends Native {
      constructor(...args) { super(...args); window.__pcs.push(this); }
    };
  });
  const page = pages[user] = await context.newPage();
  page.setDefaultTimeout(60000);
  await page.goto(`${BASE}/#/login`);
  await page.locator('input[name=username]').fill(user);
  await page.locator('input[name=password]').fill(`test-pass-${user}`);
  await page.getByRole('button', { name: 'Sign in' }).click();
  // Подсказки «сохраните ключ», «включите уведомления» закрывают список чатов.
  await page.addLocatorHandler(page.locator('.mx_ToastContainer').getByRole('button', { name: /not now|dismiss|later|^no$/i }),
    async (button) => { await button.first().click(); }, { noWaitAfter: true });   // за одной подсказкой идёт другая
  // Окошки «что нового».
  await page.addLocatorHandler(page.getByRole('button', { name: 'Ok', exact: true }),
    async (button) => { await button.first().click(); }, { noWaitAfter: true });
  await page.getByRole('button', { name: 'User menu' }).waitFor();
  await page.evaluate((id) => { location.hash = `#/room/${id}`; }, room);
  await page.getByRole('textbox', { name: /message/i }).last().waitFor();
  return page;
}

async function received(page) {
  const all = [];
  for (const frame of page.frames()) {
    all.push(...await frame.evaluate(async () => {
      const out = [];
      for (const pc of window.__pcs ?? []) {
        for (const s of (await pc.getStats()).values()) {
          if (s.type === 'inbound-rtp') out.push({ kind: s.kind, bytes: s.bytesReceived, frames: s.framesDecoded ?? 0 });
        }
      }
      return out;
    }).catch(() => []));
  }
  const sum = (kind, key) => all.filter((s) => s.kind === kind).reduce((n, s) => n + s[key], 0);
  return { video: sum('video', 'bytes'), frames: sum('video', 'frames'), audio: sum('audio', 'bytes') };
}

try {
  const room = await prepare();
  const [pavel, maria] = await Promise.all([enter(PAVEL, room), enter(MARIA, room, second)]);
  console.log('ok   оба вошли в веб-версию и открыли чат');

  const text = `проверка ${Date.now()}`;
  await pavel.getByRole('textbox', { name: /message/i }).last().fill(text);
  await pavel.keyboard.press('Enter');
  await maria.getByText(text).first().waitFor();
  console.log('ok   зашифрованное сообщение дошло и прочитано');

  await pavel.getByRole('button', { name: /video call/i }).first().click();
  const join = (page) => page.frameLocator('iframe').first().getByRole('button', { name: /join call|start call/i });
  await join(pavel).click({ timeout: 8000 }).catch(() => {});   // экран подготовки бывает не всегда
  await maria.getByRole('button', { name: /^(join|accept)/i }).first().click();
  await join(maria).click({ timeout: 8000 }).catch(() => {});

  const deadline = Date.now() + 60000;
  let a, b;
  do {
    await new Promise((r) => setTimeout(r, 1000));
    [a, b] = await Promise.all([received(pavel), received(maria)]);
  } while (Date.now() < deadline && !(a.frames > 30 && b.frames > 30 && a.audio > 0 && b.audio > 0));
  if (!(a.frames > 30 && b.frames > 30 && a.audio > 0 && b.audio > 0)) {
    throw new Error(`видео или звук не идут: pavel ${JSON.stringify(a)}, maria ${JSON.stringify(b)}`);
  }
  console.log(`ok   видео и звук идут в обе стороны (кадров ${a.frames} и ${b.frames}; ${browser.browserType().name()} и ${second.browserType().name()})`);
} catch (error) {
  console.error('FAIL', error.message);
  process.exitCode = 1;
} finally {
  for (const [user, page] of Object.entries(pages)) {
    const shot = user.split('-')[0];
    await page.screenshot({ path: `${SHOTS}/${shot}.png` }).catch(() => {});
    if (process.exitCode) {
      for (const frame of page.frames()) {
        console.error(user, frame.url().slice(0, 80), await frame.evaluate(() =>
          [...document.querySelectorAll('button,[role=button],[role=textbox],h1,h2')].filter((e) => e.offsetParent)
            .map((e) => (e.getAttribute('aria-label') || e.innerText || '').replace(/\s+/g, ' ').slice(0, 50)).join(' | ')).catch(() => ''));
      }
    }
  }
  await browser.close();
  await second.close();
}
