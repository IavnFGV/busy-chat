"""Проверки через тот же адрес, что и у телефонов. Аргументы: before|after <файл состояния>."""
import json
import os
import ssl
import sys
import urllib.error
import urllib.request

BASE = "https://127.0.0.1:8443"
CTX = ssl._create_unverified_context()
HS = "forget-me-not"


def call(method, path, body=None, token=None, raw=False, headers=None):
    data = body if isinstance(body, bytes) else json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(BASE + path, data, {"Host": "chat.test:8443", **(headers or {})}, method=method)
    if token:
        req.add_header("Authorization", f"Bearer {token}")
    try:
        with urllib.request.urlopen(req, context=CTX, timeout=60) as r:
            code, out, head = r.status, r.read(), r.headers
    except urllib.error.HTTPError as e:
        code, out, head = e.code, e.read(), e.headers
    return code, out if raw else json.loads(out or b"{}"), head


def check(name, ok, detail=""):
    print(("ok   " if ok else "FAIL ") + name, "" if ok else detail)
    if not ok:
        sys.exit(1)


def login(user):
    code, out, _ = call("POST", "/_matrix/client/v3/login", {
        "type": "m.login.password", "identifier": {"type": "m.id.user", "user": user}, "password": f"test-pass-{user}"})
    check(f"вход {user}", code == 200 and out["user_id"] == f"@{user}:{HS}", out)
    return out


def before(state):
    code, out, _ = call("GET", "/.well-known/matrix/client")
    check("адрес сервера для Element X", code == 200 and out["m.homeserver"]["base_url"] == "https://chat.test:8443", out)
    _, _, head = call("GET", "/", raw=True)
    check("веб-версия открывается, вложенный звонок разрешён", head["X-Frame-Options"] == "SAMEORIGIN", head)
    for path in ("/_synapse/admin/v1/server_version", "/_matrix/federation/v1/version", "/_matrix/key/v2/server"):
        check(f"снаружи закрыто {path}", call("GET", path, raw=True)[0] == 404)
    for auth in (None, {"type": "m.login.dummy"}):   # остальное про коды – в tests/invite.mjs
        code, out, _ = call("POST", "/_matrix/client/v3/register", {"username": "x", "password": "x", "auth": auth})
        check("чужой без кода не зарегистрируется", code == 401 and "access_token" not in out and out["flows"]
              and all("m.login.registration_token" in f["stages"] for f in out["flows"]), out)

    a, b = login("pavel"), login("maria")
    ta, tb = a["access_token"], b["access_token"]
    _, room, _ = call("POST", "/_matrix/client/v3/createRoom", {
        "preset": "trusted_private_chat", "is_direct": True, "invite": [b["user_id"]]}, ta)
    room = room["room_id"]
    check("приглашение принято", call("POST", f"/_matrix/client/v3/join/{room}", {}, tb)[0] == 200)
    code, enc, _ = call("GET", f"/_matrix/client/v3/rooms/{room}/state/m.room.encryption", token=ta)
    check("новый чат зашифрован сам", code == 200 and enc["algorithm"] == "m.megolm.v1.aes-sha2", enc)

    code, sent, _ = call("PUT", f"/_matrix/client/v3/rooms/{room}/send/m.room.message/1",
                         {"msgtype": "m.text", "body": "привет"}, ta)
    check("сообщение ушло", code == 200, sent)
    blob = os.urandom(30 * 1024 * 1024)   # больше прежнего предела nginx в 20 МБ
    code, up, _ = call("POST", "/_matrix/media/v3/upload?filename=video.mp4", blob, ta,
                       headers={"Content-Type": "application/octet-stream"})
    check("файл 30 МБ загружен", code == 200, up)
    media = up["content_uri"].removeprefix("mxc://")
    code, got, _ = call("GET", f"/_matrix/client/v1/media/download/{media}", token=tb, raw=True)
    check("второй человек его скачал", code == 200 and got == blob)

    code, tr, _ = call("GET", "/_matrix/client/v1/rtc/transports", token=ta)
    check("сервер звонков объявлен", code == 200 and "wss://chat.test:8443/livekit/sfu" in json.dumps(tr), tr)
    code, oid, _ = call("POST", f"/_matrix/client/v3/user/{a['user_id']}/openid/request_token", {}, ta)
    check("openid", code == 200 and oid["matrix_server_name"] == HS, oid)
    code, jwt, _ = call("POST", "/livekit/jwt/sfu/get", {
        "room": room, "openid_token": oid, "device_id": a["device_id"]})
    check("пропуск в звонок старым способом", code == 200 and jwt.get("jwt"), jwt)

    json.dump({"room": room, "event": sent["event_id"], "media": media, "size": len(blob), "token": tb,
               "user": b["user_id"]}, open(state, "w"))


def say(state):
    s = json.load(open(state))
    text = sys.argv[3]
    code, out, _ = call("PUT", f"/_matrix/client/v3/rooms/{s['room']}/send/m.room.message/{abs(hash(text))}",
                        {"msgtype": "m.text", "body": text}, s["token"])
    check(f"сообщение «{text}»", code == 200, out)
    s.setdefault("said", []).append([out["event_id"], text])
    json.dump(s, open(state, "w"))


def after(state):
    s = json.load(open(state))
    code, who, _ = call("GET", "/_matrix/client/v3/account/whoami", token=s["token"])
    check("после переезда прежний вход действует", code == 200 and who["user_id"] == s["user"], who)
    code, ev, _ = call("GET", f"/_matrix/client/v3/rooms/{s['room']}/event/{s['event']}", token=s["token"])
    check("сообщение на месте", code == 200 and ev["content"]["body"] == "привет", ev)
    for event, text in s["said"]:
        code, ev, _ = call("GET", f"/_matrix/client/v3/rooms/{s['room']}/event/{event}", token=s["token"])
        check(f"«{text}» восстановлено", code == 200 and ev["content"]["body"] == text, ev)
    code, got, _ = call("GET", f"/_matrix/client/v1/media/download/{s['media']}", token=s["token"], raw=True)
    check("файл на месте", code == 200 and len(got) == s["size"])
    a = login("pavel")
    code, out, _ = call("PUT", f"/_matrix/client/v3/rooms/{s['room']}/send/m.room.message/2",
                        {"msgtype": "m.text", "body": "ещё"}, a["access_token"])
    check("новое сообщение уходит", code == 200, out)


{"before": before, "say": say, "after": after}[sys.argv[1]](sys.argv[2])
