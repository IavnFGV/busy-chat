// Телефон: регистрация без входа в браузере. Обычный экран сразу входит и заводит ключи шифрования в браузере,
// и потом Element X просит подтвердить личность с «другого устройства». Экран mobile_register – готовый, из Element Web.
(() => {
  const swap = () => { if (/^#\/register\b/.test(location.hash)) location.replace('#/mobile_register'); };
  if (!/Android|iPhone|iPad|iPod/.test(navigator.userAgent)) return;
  swap();
  addEventListener('hashchange', swap);
})();
