// Поддельный Telegram Mini App для проверок странички: подпись владельца и window.Telegram.
import { createHmac } from 'node:crypto';

export const OWNER = +process.env.ADMIN_BOT_OWNER_ID;
export function sign({ user = OWNER, token = process.env.ADMIN_BOT_TOKEN, when = Math.floor(Date.now() / 1000) } = {}) {
  const values = { auth_date: `${when}`, query_id: 'AAE', user: JSON.stringify({ id: user, first_name: 'Анна' }) };
  const text = Object.keys(values).sort().map((k) => `${k}=${values[k]}`).join('\n');
  const secret = createHmac('sha256', 'WebAppData').update(token).digest();
  return new URLSearchParams({ ...values, hash: createHmac('sha256', secret).update(text).digest('hex') }).toString();
}
// Вместо файла с telegram.org. Запоминает, о чём страничка просила Telegram.
export const TELEGRAM = `(() => { const on = {}, set = window.__tg ?? {}; let back;
  window.Telegram = { WebApp: { initData: set.initData ?? '', colorScheme: set.scheme ?? 'light', version: '9.1', asked: { shown: false },
    isVersionAtLeast: () => true, ready() { this.asked.ready = true; }, expand() {}, setHeaderColor(c) { this.asked.header = c; }, setBackgroundColor() {},
    onEvent(name, f) { on[name] = f; }, openTelegramLink(url) { this.asked.link = url; },
    BackButton: { onClick(f) { back = f; }, offClick() { back = null; }, show() { Telegram.WebApp.asked.shown = true; }, hide() { Telegram.WebApp.asked.shown = false; } },
    turn(scheme) { this.colorScheme = scheme; on.themeChanged(); }, back() { back?.(); } } }; })();`;
