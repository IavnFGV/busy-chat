"""Поддельные egress-proxy и Telegram для стенда. Бот ходит сюда как к настоящим: CONNECT api.telegram.org:443, потом TLS.

Порт 3128 – прокси. Порт 8444 – ручка для теста: POST /push кладёт update, GET /sent отдаёт всё, что прислал бот.
"""
import json
import ssl
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

TOKEN = "123456:test-token"
TLS = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
TLS.load_cert_chain("/tls/tls-telegram.crt", "/tls/tls-telegram.key")
updates, sent, refused, news = [], [], [], threading.Condition()
profile = {}   # что бот о себе записал
confirmed = [0]   # как настоящий Telegram: подтверждённое (offset) второй раз не отдаёт, даже после перезапуска бота


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def body(self):
        return json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))) or b"{}")

    def reply(self, data, code=200):
        out = json.dumps(data).encode()
        self.send_response(code)
        self.send_header("Content-Length", str(len(out)))
        self.end_headers()
        self.wfile.write(out)


class Control(Handler):
    def do_GET(self):
        self.reply({"sent": sent, "refused": refused})

    def do_POST(self):
        with news:
            updates.append({"update_id": len(updates) + 1, **self.body()})
            news.notify_all()
        self.reply({"update_id": len(updates)})


class Proxy(Handler):
    def do_CONNECT(self):
        if self.path != "api.telegram.org:443":
            refused.append(self.path)
            return self.send_error(403)
        self.send_response(200)
        self.end_headers()
        self.connection = TLS.wrap_socket(self.connection, server_side=True)
        self.rfile, self.wfile = self.connection.makefile("rb"), self.connection.makefile("wb", 0)
        self.close_connection = False

    def do_POST(self):
        if not self.path.startswith(f"/bot{TOKEN}/"):
            return self.reply({"ok": False}, 401)
        method = self.path.rsplit("/", 1)[1]
        if method == "setMyProfilePhoto":   # приходит формой; первый раз отказываем: боту это не должно мешать
            data = self.rfile.read(int(self.headers["Content-Length"]))
            head, _, rest = data.partition(b'name="file"; filename="photo.jpg"\r\nContent-Type: image/jpeg\r\n\r\n')
            good = (self.headers["Content-Type"].startswith("multipart/form-data; boundary=") and rest.startswith(b"\xff\xd8\xff")
                    and b'name="photo"\r\n\r\n{"type": "static", "photo": "attach://file"}' in head)
            first = not any(m["method"] == method for m in sent)
            sent.append({"method": method, "good": good, "accepted": good and not first})
            return self.reply({"ok": good and not first, "result": True}, 200 if good and not first else 400)
        body = self.body()
        if method.startswith("getMy"):   # getMyName → {"name": …}, getMyCommands → список
            what = method.removeprefix("getMy")
            return self.reply({"ok": True, "result": profile.get(what, [] if what == "Commands" else {})})
        if method.startswith("setMy"):
            profile[method.removeprefix("setMy")] = body.get("commands", body)
        if method == "getChatMenuButton":
            return self.reply({"ok": True, "result": profile.get(f"menu{body['chat_id']}", {"type": "commands"})})
        if method == "setChatMenuButton":
            profile[f"menu{body['chat_id']}"] = body["menu_button"]
        if method != "getUpdates":
            sent.append({"method": method, **body})
            return self.reply({"ok": True, "result": True})
        with news:
            confirmed[0], end = max(confirmed[0], body.get("offset") or 0), time.time() + body["timeout"]
            while not (fresh := [u for u in updates if u["update_id"] >= confirmed[0]]) and time.time() < end:
                news.wait(end - time.time())
        self.reply({"ok": True, "result": fresh})


threading.Thread(target=ThreadingHTTPServer(("", 8444), Control).serve_forever, daemon=True).start()
ThreadingHTTPServer(("", 3128), Proxy).serve_forever()
