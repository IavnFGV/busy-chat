"""Страничка админ-бота: маленький HTTP рядом с ботом. Саму страничку отдаёт router, сюда приходит только /api/.

Кто пришёл, говорит подпись Telegram (initData) в заголовке X-Telegram-Init-Data. Проверяется на каждый запрос, кроме
здоровья. Новое действие – функция и строка в ROUTES. В журнал не попадают ни подпись, ни коды, ни имена.
"""
import collections
import hashlib
import hmac
import json
import os
import pathlib
import re
import secrets
import threading
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import parse_qsl

import invites

PORT, BODY, AGE = 8080, 1024, 3600   # предел тела в байтах, сколько секунд живёт подпись
WORKERS = 3                          # роли в базе разрешено 4 соединения, одно занимает сам бот


ACCOUNTS = "http://router:8081/account"   # дальше – synapse/family_accounts.py
BACKUP = pathlib.Path("/config/backup.json")   # пишет infra/scheduled-tasks/backup-to-drive-sync.sh
# Что проверяет «Состояние»: ключ для странички и путь на router.
PARTS = {"chat": "/_matrix/client/versions", "web": "/config.json", "calls": "/livekit/sfu/", "passes": "/livekit/jwt/healthz"}


class Refused(Exception):
    def __init__(self, status, error):
        super().__init__(error)
        self.status, self.error = status, error


def check(raw, token, owner, now=None):
    """Подпись Mini App: https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app"""
    now = time.time() if now is None else now
    try:
        pairs = parse_qsl(raw, keep_blank_values=True, strict_parsing=True, errors="strict", max_num_fields=32) if raw else []
    except ValueError:
        raise Refused(401, "signature") from None
    values = dict(pairs)
    if len(values) != len(pairs) or "hash" not in values:   # повторённое поле можно прочитать двояко
        raise Refused(401, "signature")
    given = values.pop("hash")
    text = "\n".join(f"{key}={values[key]}" for key in sorted(values))
    secret = hmac.new(b"WebAppData", token.encode(), hashlib.sha256).digest()
    if not hmac.compare_digest(hmac.new(secret, text.encode(), hashlib.sha256).hexdigest().encode(), given.encode()):
        raise Refused(401, "signature")
    try:
        when, user = int(values["auth_date"]), json.loads(values["user"])["id"]
    except (KeyError, ValueError, TypeError):
        raise Refused(401, "signature") from None
    if not now - AGE <= when <= now + 60:   # минута – на расхождение часов
        raise Refused(401, "expired")
    if type(user) is not int or user != owner:
        raise Refused(403, "foreign")


class Api:
    def __init__(self, config, with_database, log):
        self.token, self.owner, self.address = config["token"], int(config["owner"]), config["address"]
        self.server, self.key = config["server"], config["accounts_key"]
        self.with_database, self.log = with_database, log
        self.made, self.lock = collections.OrderedDict(), threading.Lock()

    def me(self, body):
        return {"ok": True}

    def invite(self, body):
        """Номер попытки (key) присылает страничка: повтор после обрыва или двойное нажатие вернёт ту же ссылку."""
        key = body.get("key")
        if not isinstance(key, str) or not re.fullmatch(r"[\w-]{8,64}", key, re.ASCII):
            raise Refused(400, "bad")
        with self.lock:
            if key not in self.made:
                people, days = invites.PEOPLE, invites.DAYS
                code, end = self.with_database(lambda db: invites.create(db, people, days))
                self.made[key] = {"code": code, "end": end, "link": invites.link(self.address, code, end),
                                  "about": invites.about(people, days), "share": invites.share(people, days)}
                while len(self.made) > 50:
                    self.made.popitem(last=False)
            return self.made[key]

    def off(self, body):
        code = invites.normal(body["code"]) if isinstance(body.get("code"), str) else None
        if not code:
            raise Refused(400, "bad")
        if not self.with_database(lambda db: invites.close(db, code)):
            raise Refused(404, "unknown")
        return {"ok": True}

    def people(self, body):
        def read(db):
            with db.cursor() as cur:
                cur.execute("SELECT * FROM admin_bot.people()")
                return cur.fetchall()
        return {"people": [{"name": user[1:].split(":")[0], "shown": shown, "created": created, "devices": devices}
                           for user, shown, created, devices in self.with_database(read)]}

    def account(self, action, name, **more):
        if not isinstance(name, str) or not re.fullmatch(r"[a-z0-9._=/+-]{1,200}", name):
            raise Refused(400, "bad")
        data = json.dumps({"action": action, "user": f"@{name}:{self.server}", **more}).encode()
        request = urllib.request.Request(ACCOUNTS, data, {"X-Family-Key": self.key, "Content-Type": "application/json"})
        try:
            with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(request, timeout=15):
                return {"ok": True}
        except urllib.error.HTTPError as error:
            if error.code == 404:
                raise Refused(404, "gone") from None
            raise

    def password(self, body):
        """Пароль придумываем здесь и показываем один раз. 16 случайных цифр, как в коде: их легко продиктовать."""
        password = "-".join(f"{secrets.randbelow(10 ** 4):04}" for _ in range(4))
        self.account("password", body.get("name"), password=password)
        return {"password": password}

    def device(self, body):
        if not isinstance(body.get("device"), str):
            raise Refused(400, "bad")
        return self.account("device", body.get("name"), device=body["device"])

    def close(self, body):
        with self.lock:   # два закрытия сразу не должны оставить чат без людей
            if len(self.people({})["people"]) < 2:
                raise Refused(409, "last")
            return self.account("close", body.get("name"))

    def state(self, body):
        def works(path):
            try:
                with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(f"http://router:8080{path}", timeout=3):
                    return True
            except OSError:   # и отказ, и молчание
                return False
        disk = os.statvfs("/config")   # каталог лежит на диске сервера
        try:
            backup = json.loads(BACKUP.read_text())
        except (OSError, ValueError):
            backup = None
        return {"parts": {name: works(path) for name, path in PARTS.items()}, "backup": backup, "now": int(time.time()),
                "disk": {"free": disk.f_bavail * disk.f_frsize, "total": disk.f_blocks * disk.f_frsize}}

    ROUTES = {("GET", "/api/me"): me, ("GET", "/api/people"): people, ("GET", "/api/state"): state,
              ("POST", "/api/people/password"): password, ("POST", "/api/people/device"): device, ("POST", "/api/people/close"): close,
              ("POST", "/api/invites"): invite, ("POST", "/api/invites/off"): off}

    def answer(self, method, path, headers, read):
        if (method, path) == ("GET", "/api/health"):
            return {"ok": True}
        check(headers.get("X-Telegram-Init-Data"), self.token, self.owner)
        action = self.ROUTES.get((method, path))
        if not action:
            known = any(path == route for _, route in self.ROUTES)
            raise Refused(405 if known else 404, "bad")
        body = {}
        if method == "POST":
            length = headers.get("Content-Length") or ""
            if not re.fullmatch(r"\d{1,9}", length, re.ASCII):
                raise Refused(411, "bad")
            if int(length) > BODY:
                raise Refused(413, "bad")
            try:
                body = json.loads(read(int(length)))
            except ValueError:
                body = None
            if not isinstance(body, dict):
                raise Refused(400, "bad")
        return action(self, body)


def handler(api):
    class Handler(BaseHTTPRequestHandler):
        timeout = 10   # секунд на каждое ожидание: молчащий собеседник не держит поток

        def log_message(self, *args):
            pass

        def respond(self):
            try:
                status, out = 200, api.answer(self.command, self.path, self.headers, self.rfile.read)
            except Refused as refused:
                status, out = refused.status, {"error": refused.error}
            except Exception as error:   # в тексте ошибки могут быть код или пароль базы: в журнал только её вид
                api.log(f"страничка: {type(error).__name__}")
                status, out = 500, {"error": "broken"}
            data = json.dumps(out, ensure_ascii=False).encode()
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(data)

        do_GET = do_POST = respond

    return Handler


class Server(HTTPServer):
    """Несколько постоянных потоков вместо потока на запрос: у контейнера предел процессов."""
    request_queue_size = 32

    def __init__(self, address, api):
        self.api, self.pool = api, ThreadPoolExecutor(WORKERS)
        super().__init__(address, handler(api))

    def process_request(self, request, client):
        self.pool.submit(self.work, request, client)

    def work(self, request, client):
        try:
            self.finish_request(request, client)
        except Exception as error:   # собеседник ушёл или молчит
            self.api.log(f"страничка: {type(error).__name__}")
        finally:
            self.shutdown_request(request)


def start(config, with_database, log):
    """Живёт в своём потоке. Упадёт страничка – бот работает, и наоборот."""
    def run():
        while True:
            try:
                with Server(("", PORT), Api(config, with_database, log)) as server:
                    server.serve_forever()
            except Exception as error:
                log(f"страничка: {type(error).__name__}")
            time.sleep(10)
    threading.Thread(target=run, daemon=True, name="page").start()
