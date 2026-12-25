// Firefox и WebKit для стенда. Подменять адреса умеет только Chromium, поэтому адрес стенда даёт маленький прокси.
// Наружу он не пускает, а кто просился – записывает в away.
import { createServer } from 'node:http';
import { connect } from 'node:net';
import * as playwright from 'playwright';

export async function launch(which, { calls = false } = {}) {
  const away = [], proxy = createServer((_, response) => { response.statusCode = 502; response.end(); });
  proxy.on('connect', (request, socket) => {
    socket.on('error', () => {});
    if (request.url !== 'chat.test:8443') { away.push(request.url); socket.end('HTTP/1.1 502 No\r\n\r\n'); return; }
    const upstream = connect(8443, '127.0.0.1', () => { socket.write('HTTP/1.1 200 OK\r\n\r\n'); upstream.pipe(socket).pipe(upstream); });
    for (const s of [socket, upstream]) s.on('error', () => { socket.destroy(); upstream.destroy(); });
  });
  await new Promise((done) => proxy.listen(0, '127.0.0.1', done));
  proxy.unref();
  // Через прокси Firefox не пускает звонки по UDP. Для звонка (calls) адрес ему подменяет настройка: имя ведёт на этот компьютер.
  const browser = await playwright[which].launch({ ...(!calls && { proxy: { server: `http://127.0.0.1:${proxy.address().port}` } }),
    ...(which === 'firefox' && { firefoxUserPrefs: { 'media.navigator.streams.fake': true, 'media.navigator.permission.disabled': true,
      'media.peerconnection.ice.loopback': true, 'media.peerconnection.ice.obfuscate_host_addresses': false, ...(calls && { 'network.dns.localDomains': 'chat.test' }) } }) });
  return { browser, away };
}
