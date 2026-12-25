// Страница приглашения: /invite/#<код>-<когда истекает, секунды>. Регистрирует через обычное API Matrix.
// Код и пароль живут только в памяти страницы: ни в хранилище, ни в адресах запросов, ни в журналах их нет.
// Срок в ссылке – только подсказка для человека, решает сервер.
const $ = (id) => document.getElementById(id);
const PHONE = /Android|iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const IOS = PHONE && !/Android/.test(navigator.userAgent);
let code, expires, session, shown, lost;   // lost – имя, на котором оборвалась связь

function show(id, title) {
  for (const section of document.querySelectorAll('section')) section.hidden = section.id !== id;
  const h1 = $(id).querySelector('h1');
  if (title) h1.textContent = title;
  if (shown) h1?.focus();   // при смене экрана программа чтения с экрана прочтёт новый заголовок
  shown = id;
}
function over(title, reason, again) {
  $('reason').textContent = reason;
  $('again').hidden = !again;
  show('over', title);
}
const ASK = 'Попросите новую ссылку у того, кто вас пригласил.';
const expired = () => over('Срок ссылки вышел', ASK);
const spent = () => expires < Date.now() ? expired()
  : over('Ссылка больше не действует', `По ней уже создали аккаунт, или её отключили. ${ASK}`);
const trouble = (slow) => over('Не получилось проверить ссылку', slow ? 'Слишком много попыток. Подождите минуту.' : 'Проверьте, есть ли интернет.', true);

async function api(method, path, body, token) {
  const response = await fetch(`/_matrix/client/${path}`, { method, body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) } });
  return { status: response.status, ...await response.json().catch(() => ({})) };
}

async function start() {
  session = undefined;
  if (location.hash === '#done') return done();
  const link = location.hash.match(/^#(\d{4}(?:-\d{4}){3})(?:-(\d{10}))?$/);
  if (!location.hash.slice(1)) return over('Нужно приглашение', 'Аккаунт в этом чате создают по ссылке-приглашению. Попросите её у того, кто вас зовёт.');
  if (!link) return over('Ссылка повреждена', `Похоже, она скопирована не целиком. Откройте её ещё раз из сообщения. Не поможет – ${ASK.toLowerCase()}`);
  code = link[1];
  expires = link[2] ? link[2] * 1000 : Infinity;
  show('wait');
  try {
    // Код идёт в заголовке: адреса запросов попадают в журналы, заголовки – нет.
    const response = await fetch('check', { cache: 'no-store', headers: { 'X-Invite': code } });
    if (!response.ok) return trouble(response.status === 429);
    if (!(await response.json()).valid) return spent();
  } catch { return trouble(); }
  $('until').textContent = expires === Infinity ? '' : `Ссылка действует до ${new Date(expires)
    .toLocaleString('ru', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).replace(' в ', ', ')}.`;
  show('join');
}

// ---- Поля ----
const note = (field, text) => {
  $(`${field}-note`).textContent = text;
  if (field !== 'form') $(field).setAttribute('aria-invalid', String(!!text));
  return !text;
};
const username = () => $('username').value.trim().toLowerCase();
function nameProblem(name) {
  if (!name) return 'Придумайте имя для входа.';
  if (/[^a-z0-9._-]/.test(name)) return 'Здесь подходят только латинские буквы, цифры, точка, дефис и _.';
  if (name.startsWith('_')) return 'Имя не может начинаться с _.';
  if (!/[a-z]/.test(name)) return 'Добавьте хотя бы одну букву.';
  return '';
}
const TAKEN = 'Это имя уже занято, придумайте другое.';
async function checkName() {
  const name = username(), problem = nameProblem(name);
  if (!note('username', problem)) return false;
  if (name === lost) return true;   // могло уже создаться у нас же: сервер узнает попытку по session
  const answer = await api('GET', `v3/register/available?username=${encodeURIComponent(name)}`).catch(() => ({}));
  if (name !== username()) return false;   // пока ждали ответа, имя поменяли
  // Нет ответа – не мешаем: при создании аккаунта сервер проверит ещё раз.
  return note('username', answer.errcode === 'M_USER_IN_USE' ? TAKEN : ['M_INVALID_USERNAME', 'M_EXCLUSIVE'].includes(answer.errcode) ? 'Такое имя не подходит, придумайте другое.' : '');
}
function checkPassword() {
  const password = $('password').value;
  return note('password', [...password].length < 10 ? 'Пароль слишком короткий: нужно хотя бы 10 знаков.'
    : new Set(password).size < 5 || /^\d+$/.test(password) || password.toLowerCase() === username() ? 'Такой пароль легко угадать, придумайте другой.' : '');
}
$('username').addEventListener('change', checkName);
$('username').addEventListener('input', () => note('username', /[^a-z0-9._\-\s]/i.test($('username').value) ? nameProblem(username()) : ''));
$('password').addEventListener('input', () => note('password', ''));
$('reveal').addEventListener('click', () => {
  const open = $('password').type === 'password';
  $('password').type = open ? 'text' : 'password';
  $('reveal').textContent = open ? 'Скрыть' : 'Показать';
  $('reveal').setAttribute('aria-pressed', open);
});

// ---- Создание аккаунта ----
async function register(body) {
  // Код – последним шагом: он тратится вместе с созданием аккаунта, и незаконченная попытка ссылку не портит.
  if (!session) {
    const first = await api('POST', 'v3/register', { ...body, auth: { type: 'm.login.dummy' } });
    if (!first.session) return first;
    session = first.session;
  }
  return api('POST', 'v3/register', { ...body, auth: { type: 'm.login.registration_token', token: code, session } });
}
document.querySelector('form').addEventListener('submit', async (event) => {
  event.preventDefault();
  if ($('create').disabled) return;
  note('form', '');
  $('create').disabled = true;
  $('create').textContent = 'Создаю…';
  try {
    const good = [checkPassword(), await checkName()];
    if (!good.every(Boolean)) return $(good[1] ? 'password' : 'username').focus();
    const name = username(), password = $('password').value;
    const account = await register({ username: name, password, inhibit_login: true });
    if (account.user_id) return await finish(account.user_id, password);
    if (account.errcode === 'M_USER_IN_USE') { note('username', TAKEN); return $('username').focus(); }
    if (account.errcode === 'M_UNAUTHORIZED') return spent();
    if (account.status === 400) session = undefined;   // попытка устарела: следующая начнётся заново
    note('form', account.status === 429 ? 'Слишком много попыток. Подождите минуту и нажмите ещё раз.' : 'Не получилось. Нажмите ещё раз через минуту.');
  } catch {
    if (session) lost = username();
    note('form', 'Нет связи с чатом. Проверьте интернет и нажмите ещё раз.');
  } finally {
    $('create').disabled = false;
    $('create').textContent = 'Создать аккаунт';
  }
});

async function finish(user, password) {
  history.replaceState(null, '', '#done');   // ссылка уже потрачена: перезагрузка покажет, что делать дальше
  $('password').value = '';
  const name = user.slice(1).split(':')[0], shownName = $('shown').value.trim();
  const toChat = !PHONE && !signedIn();
  if (toChat) show('desk');
  const entry = (shownName || toChat) && await settle(user, password, shownName, toChat).catch(() => {});
  if (entry) return location.replace(entry);
  done(name);
}
// Короткий вход, чтобы записать имя и взять пропуск в чат. Потом выходим: первым устройством станет Element X
// и не попросит подтвердить личность. Не получилось – не страшно, аккаунт уже есть.
async function settle(user, password, shownName, toChat) {
  const { access_token: token } = await api('POST', 'v3/login', { type: 'm.login.password',
    identifier: { type: 'm.id.user', user }, password, initial_device_display_name: 'Приглашение' });
  if (!token) return;
  try {
    if (shownName) await api('PUT', `v3/profile/${encodeURIComponent(user)}/displayname`, { displayname: shownName }, token).catch(() => {});
    return toChat && await chatEntry(user, password, token);
  } finally {
    await api('POST', 'v3/logout', {}, token).catch(() => {});
  }
}
// Вход в Element Web без второго ввода пароля: одноразовый пропуск на минуту, как после входа через SSO.
async function chatEntry(user, password, token) {
  const ask = (auth) => api('POST', 'v1/login/get_token', auth ? { auth } : {}, token);
  const { session: step } = await ask();
  const { login_token } = await ask({ type: 'm.login.password', identifier: { type: 'm.id.user', user }, password, session: step });
  if (!login_token) return;
  localStorage.setItem('mx_sso_hs_url', location.origin);   // Element берёт отсюда адрес сервера
  return `/?loginToken=${encodeURIComponent(login_token)}`;
}
function signedIn() { try { return !!localStorage.getItem('mx_user_id'); } catch { return true; } }

function done(name) {
  if (!PHONE) {
    if (signedIn()) return show('busy', name && `Готово, ${name}`);
    return location.replace(name ? `/#/login?defaultUsername=${encodeURIComponent(name)}` : '/');
  }
  $('server').textContent = location.host;
  if (name) $('who').textContent = `Войдите: имя ${name} и пароль, который вы придумали.`;
  for (const link of document.querySelectorAll('[data-store]')) link.hidden = (link.dataset.store === 'ios') !== IOS;
  show('phone', name && `Готово, ${name}`);
}
$('copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText($('server').textContent);
    $('copy').textContent = 'Скопировано';
  } catch {   // не дали доступ к буферу: выделяем, чтобы скопировать руками
    getSelection().selectAllChildren($('server'));
  }
});

$('again').addEventListener('click', start);
addEventListener('hashchange', start);   // в ту же вкладку вставили другую ссылку
start();
