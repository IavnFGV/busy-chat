#!/usr/bin/env python3
"""Вход на страничку админ-бота и её HTTP без стенда: подпись Telegram, пределы, двойное нажатие. Секунды."""
import hashlib
import hmac
import json
import socket
import sys
import threading
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlencode

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "admin"))
import api  # noqa: E402

TOKEN, OWNER, NOW = "123456:test-token", 777, int(time.time())


def sign(token=TOKEN, user=OWNER, when=NOW, extra={}):
    values = {"auth_date": str(when), "query_id": "AAE", "signature": "ed25519", "user": json.dumps({"id": user, "first_name": "Анна & Ко"})} | extra
    text = "\n".join(f"{k}={values[k]}" for k in sorted(values))
    secret = hmac.new(b"WebAppData", token.encode(), hashlib.sha256).digest()
    return urlencode({**values, "hash": hmac.new(secret, text.encode(), hashlib.sha256).hexdigest()})


def verdict(raw):
    try:
        api.check(raw, TOKEN, OWNER, NOW)
        return "ok"
    except api.Refused as refused:
        return f"{refused.status} {refused.error}"


good = sign()
for what, raw, expected in [
    ("владелец", good, "ok"),
    ("часы спешат на полминуты", sign(when=NOW + 30), "ok"),
    ("почти час", sign(when=NOW - 3590), "ok"),
    ("просрочена", sign(when=NOW - 3601), "401 expired"),
    ("из будущего", sign(when=NOW + 120), "401 expired"),
    ("чужой человек", sign(user=999), "403 foreign"),
    ("ID строкой", sign(user="777"), "403 foreign"),
    ("ID true", sign(user=True), "403 foreign"),
    ("чужой токен", sign(token="1:other"), "401 signature"),
    ("подменили человека", good.replace("777", "778"), "401 signature"),
    ("поле добавлено", good + "&x=1", "401 signature"),
    ("поле повторено", good + f"&auth_date={NOW}", "401 signature"),
    ("хэш повторён", good + "&hash=1", "401 signature"),
    ("хэш не буквами", good.split("&hash=")[0] + "&hash=%D1%8F", "401 signature"),
    ("нет хэша", good.split("&hash=")[0], "401 signature"),
    ("пусто", "", "401 signature"), ("нет заголовка", None, "401 signature"), ("мусор", "%%%", "401 signature"),
    ("полей слишком много", "&".join(f"a{i}=1" for i in range(99)), "401 signature"),
    ("время словом", sign(when="now"), "401 signature"),
    ("человек не человек", sign(extra={"user": "[]"}), "401 signature"),
]:
    assert verdict(raw) == expected, f"{what}: {verdict(raw)}, а нужно {expected}"
print("ok   подпись: верная, чужая, поддельная, просроченная, из будущего, пустая, с повтором")

made, log = [], []


def with_database(action):
    time.sleep(.1)
    return action(None)


def create(db, people, days):
    made.append((people, days))
    return f"0000-0000-0000-{len(made):04}", NOW + 86400


api.invites.create = create
api.invites.close = lambda db, code: code.endswith("0001")
server = api.Server(("127.0.0.1", 0), api.Api({"token": TOKEN, "owner": str(OWNER), "address": "https://chat.test", "server": "chat", "accounts_key": "k" * 64}, with_database, log.append))
threading.Thread(target=server.serve_forever, daemon=True).start()
port = server.server_address[1]


def call(method, path, body=None, raw=good, data=None):
    if body is not None:
        data = json.dumps(body).encode()
    request = urllib.request.Request(f"http://127.0.0.1:{port}{path}", data, {"X-Telegram-Init-Data": raw} if raw else {}, method=method)
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            return response.status, json.load(response)
    except urllib.error.HTTPError as error:
        return error.code, json.load(error)


assert call("GET", "/api/health", raw=None)[0] == 200
for method, path in [("GET", "/api/me"), ("POST", "/api/invites"), ("POST", "/api/invites/off"), ("GET", "/api/none")]:
    assert call(method, path, {} if method == "POST" else None, raw=None) == (401, {"error": "signature"}), path
assert call("GET", "/api/me") == (200, {"ok": True})
assert call("GET", "/api/invites")[0] == 405 and call("POST", "/api/me", {})[0] == 405 and call("GET", "/api/none")[0] == 404
with ThreadPoolExecutor(8) as pool:
    answers = list(pool.map(lambda _: call("POST", "/api/invites", {"key": "one-try-1"}), range(8)))
assert len(made) == 1 and made[0] == (1, 1) and all(a == answers[0] and a[0] == 200 for a in answers), answers
assert answers[0][1]["link"] == f"https://chat.test/invite/#0000-0000-0000-0001-{NOW + 86400}"
assert call("POST", "/api/invites", {"key": "other-try"})[1]["code"] != answers[0][1]["code"]
assert call("POST", "/api/invites/off", {"code": "0000-0000-0000-0001"})[0] == 200
unknown = call("POST", "/api/invites/off", {"code": "0000-0000-0000-0009"})
assert unknown == (404, {"error": "unknown"}), (unknown, log)
for body in ({}, {"key": 5}, {"key": "x"}, {"key": "a b c d e f g"}, []):
    assert call("POST", "/api/invites", body)[0] == 400, body
assert call("POST", "/api/invites", data=b"{")[0] == 400
assert call("POST", "/api/invites", data=b" " * 2000)[0] == 413
print("ok   HTTP: без подписи отказ, меняет только POST, двойное нажатие – одна ссылка, большое и кривое тело")

# Люди: имя проверяется до Synapse, последнего не закрыть.
api.Api.people = lambda self, body: {"people": [{"name": "anna"}]}
assert call("POST", "/api/people/close", {"name": "anna"}) == (409, {"error": "last"})
for path, body in [("password", {}), ("password", {"name": "Анна"}), ("password", {"name": "a:evil"}), ("device", {"name": "anna"}), ("device", {"name": "anna", "device": 5})]:
    assert call("POST", f"/api/people/{path}", body)[0] == 400, body
for path in ("/api/people", "/api/state"):
    assert call("GET", path, raw=None)[0] == 401 and call("POST", path, {})[0] == 405, path
print("ok   люди: последнего не закрыть, кривые имена не проходят, без подписи отказ")

# Молчащие собеседники занимают все потоки, но ненадолго.
silent = [socket.create_connection(("127.0.0.1", port)) for _ in range(api.WORKERS)]
start = time.time()
assert call("GET", "/api/me")[0] == 200 and time.time() - start < 15
api.invites.create = lambda *args: 1 / 0
assert call("POST", "/api/invites", {"key": "will-fail"}) == (500, {"error": "broken"})
assert call("GET", "/api/me")[0] == 200
assert all(line.startswith("страничка: ") and " " not in line[11:] for line in log), log
print("ok   молчащий собеседник и ошибка внутри не роняют страничку, в журнале только вид ошибки")
