// Админ-бот в Телеграме. Telegram поддельный (tests/telegram.py), остальное настоящее: код от бота регистрирует человека.
import { execFileSync, spawnSync } from 'node:child_process';
import { request } from 'playwright';

const OWNER = +process.env.ADMIN_BOT_OWNER_ID, STRANGER = 999, tag = Date.now().toString(36);
const check = (ok, text) => { if (!ok) throw new Error(text); };
const api = await request.newContext({ baseURL: 'https://127.0.0.1:8443', ignoreHTTPSErrors: true });
const compose = (...args) => execFileSync('docker', ['compose', ...args], { encoding: 'utf8' });
const python = (code) => spawnSync('docker', ['compose', 'exec', '-T', 'admin-bot', 'python', '-c', code], { encoding: 'utf8' });

const state = async () => (await api.get('http://127.0.0.1:8444/sent')).json();
const push = (data) => api.post('http://127.0.0.1:8444/push', { data });
const write = (text, from = OWNER, chat = { id: from, type: 'private' }) => push({ message: { message_id: 1, from: { id: from }, chat, text } });
const press = (data, from = OWNER) => push({ callback_query: { id: 'q', from: { id: from }, data, message: { message_id: 1, chat: { id: from, type: 'private' } } } });
let seen = (await state()).sent.filter((m) => m.method === 'sendMessage').length;
// Ждёт count новых сообщений и возвращает их.
async function answers(count, what) {
  for (let i = 0; i < 120; i++) {
    const fresh = (await state()).sent.filter((m) => m.method === 'sendMessage').slice(seen);
    if (fresh.length >= count) { seen += fresh.length; check(fresh.length === count, `${what}: лишние сообщения ${JSON.stringify(fresh)}`); return fresh; }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`${what}: бот не ответил`);
}
async function register(user, code) {
  const body = { username: user, password: `Long-pass-${user}` };
  const post = (data) => api.post('/_matrix/client/v3/register', { data });
  const { session } = await (await post(body)).json();
  const first = await post({ ...body, auth: { type: 'm.login.registration_token', token: code, session } });
  if ((await first.json()).error) return first.status();
  return (await post({ ...body, auth: { type: 'm.login.dummy', session } })).status();
}
const codeOf = (message) => message.text.match(/^https:\/\/chat\.test:8443\/invite\/#(\d{4}(?:-\d{4}){3})-\d{10}$/m)?.[1];

try {
  // Чужой в личке, владелец в группе, чужой с кнопкой: молчание. Потом владелец – и ответ только ему.
  await write('добавить', STRANGER);
  await write('добавить', OWNER, { id: -5, type: 'group' });
  await press('off:1234-5678-9012-3456', STRANGER);
  await write('Добавить нового пользователя');
  const [text, note] = await answers(2, 'приглашение');
  const code = codeOf(text);
  check(code && !text.reply_markup.inline_keyboard && text.text.endsWith('Ссылка на 1 человека, действует сутки.')
    && note.text.includes(`…${code.slice(-4)} на 1 человека`) && note.reply_markup.inline_keyboard[0][0].callback_data === `off:${code}`, `приглашение: ${JSON.stringify([text, note])}`);
  check((await state()).sent.every((m) => m.method !== 'sendMessage' || m.chat_id === OWNER) && !(await state()).sent.some((m) => m.method === 'answerCallbackQuery'), 'бот ответил чужому');
  console.log('ok   бот молчит чужому и в группе, владельцу даёт приглашение');

  check(await register(`lena-${tag}`, code) === 200, 'код от бота не подошёл');
  const [joined] = await answers(1, 'новый человек');
  check(joined.text.includes(`Имя для входа: lena-${tag}\n`) && joined.text.includes('вошли 1 из 1'), `новый человек: ${joined.text}`);
  check(await register(`nobody-${tag}`, code) === 401, 'код на одного сработал дважды');
  console.log('ok   по коду от бота человек зарегистрировался, владельцу пришло его имя');

  await write('Приглашение на семью');
  const [family, about] = await answers(2, 'семейное приглашение');
  check(about.text.includes('на 5 человек, действует 7 дней'), about.text);
  await write('Действующие ссылки');
  const [listed] = await answers(1, 'список');
  check(listed.text.includes(codeOf(family).slice(-4)) && listed.text.includes('вошли 0 из 5, осталось 7 дней.'), `список: ${listed.text}`);
  await press(listed.reply_markup.inline_keyboard[0][0].callback_data);
  check((await answers(1, 'отключение'))[0].text.includes('отключена'), 'ссылка не отключена');
  check(await register(`nobody-${tag}`, codeOf(family)) === 401, 'отключённый код сработал');
  await write('/start');
  check((await answers(1, 'подсказка'))[0].reply_markup.keyboard, 'нет кнопок');
  await write('/family');
  await press(`off:${codeOf((await answers(2, 'команда'))[0])}`);
  await answers(1, 'отключение');
  console.log('ok   семейное приглашение, список, отключение кнопкой, команды');

  // Что бот может, если его взломают: только коды. Ни базы целиком, ни интернета, ни своих файлов.
  const sql = (query) => python(`import sys; sys.path.insert(0, "/app")
import json, psycopg2
db = psycopg2.connect(host="postgres", user="admin_bot", password=json.load(open("/config/bot.json"))["db_password"], dbname="synapse")
db.cursor().execute(${JSON.stringify(query)})`);
  check(sql('SELECT token FROM registration_tokens').status === 0, 'боту не видны коды');
  for (const query of ['SELECT name FROM users', 'SELECT serverdict FROM ui_auth_sessions', 'SELECT token FROM access_tokens',
    'DELETE FROM registration_tokens', 'UPDATE registration_tokens SET uses_allowed = 99', 'CREATE TABLE public.x ()']) {
    check(sql(query).stderr.includes('InsufficientPrivilege'), `боту разрешено: ${query}`);
  }
  check(/unreachable/.test(python('import socket; socket.create_connection(("1.1.1.1", 443), 3)').stderr), 'у бота есть прямой интернет');
  check(python('open("/app/x", "w")').status > 0 && python('open("/x", "w")').status > 0, 'бот пишет на диск');
  check(python('import socket; socket.create_connection(("synapse", 8008), 3)').status > 0, 'боту доступен Synapse');
  console.log('ok   права бота: только коды и Telegram');

  const dress = async () => (await state()).sent.filter((m) => m.method.startsWith('setMy') && m.method !== 'setMyProfilePhoto').map((m) => m.method).sort().join();
  const once = 'setMyCommands,setMyDescription,setMyName,setMyShortDescription';
  check(await dress() === once, `оформление: ${await dress()}`);
  compose('restart', 'admin-bot');
  await write('/start');
  await answers(1, 'после перезапуска');   // и ни одного повторного сообщения о новом человеке
  check(await dress() === once, 'оформление выставлено заново');
  // Картинка: первый раз поддельный Telegram отказал, со следующей попытки она стоит, и больше её не трогают.
  const photos = async () => (await state()).sent.filter((m) => m.method === 'setMyProfilePhoto');
  for (let i = 0; i < 120 && !(await photos()).some((m) => m.accepted); i++) await new Promise((r) => setTimeout(r, 500));
  compose('restart', 'admin-bot');
  await write('/start');
  await answers(1, 'после второго перезапуска');
  await new Promise((r) => setTimeout(r, 1500));
  const list = await photos();
  check(list.every((m) => m.good) && !list[0].accepted && list.filter((m) => m.accepted).length === 1 && list.at(-1).accepted, `картинка: ${JSON.stringify(list)}`);
  const log = compose('logs', '--no-log-prefix', 'admin-bot');
  check(log.includes('бот запущен') && !log.includes('test-token') && !/\d{4}-\d{4}-\d{4}-\d{4}/.test(log) && !log.includes(tag), `в журнале лишнее:\n${log}`);
  check(!(await state()).refused.length, 'бот просился не в Telegram');
  console.log('ok   оформление и картинка выставлены один раз, отказ Telegram боту не мешает, после перезапуска ничего не повторяется, в журнале нет токена, кодов и имён');
} catch (error) {
  console.error('FAIL', error.message);
  console.error(compose('logs', '--tail', '20', 'admin-bot', 'telegram'));
  process.exitCode = 1;
} finally {
  await api.dispose();
}
