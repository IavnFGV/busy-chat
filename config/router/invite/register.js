// «Создать учётную запись» на входе Element ведёт на нашу страницу приглашения. replace – чтобы «Назад» вернуло на вход.
(() => {
  const go = () => { if (/^#\/(mobile_)?register\b/.test(location.hash)) location.replace('/invite/'); };
  go();
  addEventListener('hashchange', go);
})();
