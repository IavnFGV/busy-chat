import { initData } from './telegram.js';

// Всё общение с ботом (admin/api.py). Ошибка – всегда ApiError, слова для неё – в Trouble.svelte.
export class ApiError extends Error {
  constructor(kind) { super(kind); this.kind = kind; }
}
async function call(path, body) {
  let response;
  try {
    response = await fetch(`/api/${path}`, {
      method: body ? 'POST' : 'GET', cache: 'no-store', signal: AbortSignal.timeout(20000),
      // Подпись идёт заголовком: адреса запросов попадают в журналы.
      headers: { 'X-Telegram-Init-Data': initData(), ...(body && { 'Content-Type': 'application/json' }) },
      body: body && JSON.stringify(body),
    });
  } catch { throw new ApiError('offline'); }
  const answer = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(answer.error ?? 'broken');
  return answer;
}

export const me = () => call('me');
// key – номер попытки: повтор с тем же номером вернёт ту же ссылку, а не вторую.
export const createInvite = (key) => call('invites', { key });
export const closeInvite = (code) => call('invites/off', { code });
export const people = () => call('people');
export const newPassword = (name) => call('people/password', { name });
export const dropDevice = (name, device) => call('people/device', { name, device });
export const closeAccount = (name) => call('people/close', { name });
export const state = () => call('state');
