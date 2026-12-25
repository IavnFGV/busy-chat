import { TIMES } from './garden.js';

// Всё, что знаем о Telegram. Без него страничка открывается, но дальше объяснения не пускает.
const app = () => window.Telegram?.WebApp;
export const initData = () => app()?.initData ?? '';
// Почему нет подписи: открыли обычным браузером или не загрузился файл с telegram.org.
export const missing = () => initData() ? null : !app() && /tgWebAppData=/.test(location.hash) ? 'offline' : 'outside';

export function dress() {
  const root = document.documentElement, web = app();
  const paint = () => {
    const dark = initData() ? web.colorScheme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
    root.dataset.theme = dark ? 'dark' : 'light';
    const back = getComputedStyle(root).getPropertyValue('--surface').trim();
    if (web?.isVersionAtLeast?.('6.1')) { web.setHeaderColor(back); web.setBackgroundColor(back); }
  };
  for (const [name, { seconds, css }] of Object.entries(TIMES)) root.style.setProperty(`--${name}`, `${seconds}s ${css}`);
  paint();
  let timer;
  const repaint = () => {   // CL-1 Делового сада: всё сразу перетекает в новые цвета
    root.classList.add('repaint');
    paint();
    clearTimeout(timer);
    timer = setTimeout(() => root.classList.remove('repaint'), TIMES.colours.seconds * 1000);
  };
  web?.onEvent?.('themeChanged', repaint);
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (!initData()) repaint(); });
  web?.ready?.();
  web?.expand?.();
}

// «Назад» в шапке Telegram. Возвращает, чем её убрать.
export function backButton(back) {
  const button = app()?.isVersionAtLeast?.('6.1') && app().BackButton;
  if (!button) return () => {};
  // Экран внутри раздела кладёт своё «Назад» поверх: срабатывает только верхнее.
  if (!backs.length) button.onClick(top);
  backs.push(back);
  button.show();
  return () => {
    backs.splice(backs.lastIndexOf(back), 1);
    if (!backs.length) { button.offClick(top); button.hide(); }
  };
}
const backs = [], top = () => backs.at(-1)?.();

// В ссылке есть «#», поэтому она кодируется целиком.
export const share = (link, text) =>
  app().openTelegramLink(`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`);
