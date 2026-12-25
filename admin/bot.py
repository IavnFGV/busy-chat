"""Админ-бот Незабудки в Телеграме, в сообщениях только приглашения. Отвечает только владельцу в личке, остальным молчит.
Страничка живёт рядом: api.py и page/. Там же люди и состояние.

Настройки – /config/bot.json, их пишет deploy/prepare.py. В журнал не попадают ни токен, ни коды, ни имена.
"""
import hashlib
import json
import pathlib
import secrets
import time
import urllib.error
import urllib.request

import psycopg2

import api
import invites

CONFIG = json.loads(pathlib.Path("/config/bot.json").read_text())
OWNER = int(CONFIG["owner"])
ONE, FAMILY, LIST = "Добавить человека", "Приглашение на семью", "Действующие ссылки"
KEYBOARD = {"keyboard": [[{"text": ONE}], [{"text": FAMILY}, {"text": LIST}]], "resize_keyboard": True}
HELP = (f"«{ONE}» – ссылка {invites.scope(invites.PEOPLE)}, действует {invites.term(invites.DAYS)}.\n"
        f"«{FAMILY}» – {invites.scope(invites.FAMILY)}, {invites.term(invites.FAMILY_DAYS)}.\n"
        "Перешлите сообщение со ссылкой. Когда по ней создадут аккаунт, я напишу, какое имя выбрали.")
# Как бот выглядит в Телеграме: что спросить, чем поставить, что должно быть.
PROFILE = [
    ("Name", {"name": "Forget-me-not Admin"}),
    ("ShortDescription", {"short_description": "Управление семейным чатом Forget-me-not."}),
    ("Description", {"description": "Помогаю управлять семейным чатом Forget-me-not: присылаю ссылки-приглашения. Отвечаю только владельцу."}),
    ("Commands", {"commands": [{"command": "add", "description": ONE}, {"command": "family", "description": FAMILY},
                               {"command": "list", "description": LIST}]}),
]

PHOTO = pathlib.Path("/brand/icons/bot.jpg")   # рисует brand/gen.mjs


def log(message):
    print(time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), message, flush=True)


def telegram(method, file=None, **payload):
    """file – содержимое картинки. Она едет отдельной частью, на неё ссылается attach://file."""
    kind, data = "application/json", json.dumps(payload).encode()
    if file:
        mark = secrets.token_hex(16)
        kind, parts = f"multipart/form-data; boundary={mark}", [(f'name="{key}"', json.dumps(value).encode()) for key, value in payload.items()]
        parts.append(('name="file"; filename="photo.jpg"\r\nContent-Type: image/jpeg', file))
        data = b"".join(f"--{mark}\r\nContent-Disposition: form-data; {head}\r\n\r\n".encode() + body + b"\r\n" for head, body in parts)
        data += f"--{mark}--\r\n".encode()
    request = urllib.request.Request(f"https://api.telegram.org/bot{CONFIG['token']}/{method}", data, {"Content-Type": kind})
    with urllib.request.urlopen(request, timeout=40) as response:
        return json.load(response)["result"]


def say(text, markup=None):
    telegram("sendMessage", chat_id=OWNER, text=text, reply_markup=markup or KEYBOARD,
             link_preview_options={"is_disabled": True})


def database():
    return psycopg2.connect(host="postgres", user="admin_bot", password=CONFIG["db_password"], dbname="synapse",
                            connect_timeout=5, options="-c statement_timeout=5000")


def off_button(code):
    return {"inline_keyboard": [[{"text": "Отключить", "callback_data": f"off:{code}"}]]}


def link_name(code):
    return f"Ссылка …{code[-4:]}"


def invite(db, people, days):
    code, end = invites.create(db, people, days)
    say(invites.text(CONFIG["address"], code, end, people, days))   # отдельно, чтобы переслать без лишнего
    say(f"Перешлите сообщение выше. {link_name(code)} {invites.scope(people)}, действует {invites.term(days)}.", off_button(code))


def profile():
    """Меняет только то, что отличается: на частую смену имени Telegram отвечает отказом."""
    for what, wanted in PROFILE:
        now = telegram(f"getMy{what}")
        if (now if what == "Commands" else {key: now.get(key) for key in wanted}) != (wanted["commands"] if what == "Commands" else wanted):
            telegram(f"setMy{what}", **wanted)


def photo(db):
    """Картинка бота. Прочитать её у Telegram нельзя, поэтому отметка – в базе: какому боту какую поставили."""
    file = PHOTO.read_bytes()
    value = f"{CONFIG['token'].split(':')[0]}:{hashlib.sha256(file).hexdigest()}"
    with db, db.cursor() as cur:
        cur.execute("SELECT 1 FROM admin_bot.marks WHERE name = 'photo' AND value = %s", (value,))
        if cur.fetchone():
            return
    telegram("setMyProfilePhoto", file, photo={"type": "static", "photo": "attach://file"})
    with db, db.cursor() as cur:
        cur.execute("INSERT INTO admin_bot.marks VALUES ('photo', %s) ON CONFLICT (name) DO UPDATE SET value = excluded.value", (value,))


def menu():
    """Кнопка странички слева от поля ввода, только в чате владельца."""
    wanted = {"type": "web_app", "text": "Управление", "web_app": {"url": CONFIG["page"]}}
    if telegram("getChatMenuButton", chat_id=OWNER) != wanted:
        telegram("setChatMenuButton", chat_id=OWNER, menu_button=wanted)


def active(db):
    rows = [row for row in invites.codes(db) if row[4] not in ("закрыт", "использован")]
    if not rows:
        say("Действующих ссылок нет.")
    for code, done, people, last, state in rows[:20]:
        busy = "" if state == "действует" else f" Сейчас {state}."
        say(f"{link_name(code)}: вошли {done} из {people}, {last}.{busy}", off_button(code))


def handle(db, update):
    query = update.get("callback_query")
    message = (query or {}).get("message") or update.get("message") or {}
    sender, chat = (query or message).get("from") or {}, message.get("chat") or {}
    if sender.get("id") != OWNER or chat.get("id") != OWNER or chat.get("type") != "private":
        return
    if query:
        code = invites.normal((query.get("data") or "").removeprefix("off:"))
        done = bool(code) and invites.close(db, code)
        telegram("answerCallbackQuery", callback_query_id=query["id"])
        say(f"{link_name(code)} отключена. Кто уже создал аккаунт, остаётся в чате." if done else "Такой ссылки нет.")
        return
    text = (message.get("text") or "").strip().lower().lstrip("/")
    if "семь" in text or "семей" in text or text.startswith("family"):
        invite(db, invites.FAMILY, invites.FAMILY_DAYS)
    elif text.startswith(("добав", "add")):
        invite(db, invites.PEOPLE, invites.DAYS)
    elif text.startswith(("спис", "код", "ссыл", "list", LIST.lower())):
        active(db)
    else:
        say(HELP)


def report(db):
    """Говорит владельцу, кто вошёл по коду. Помечает после отправки: лучше сказать дважды, чем ни разу."""
    with db, db.cursor() as cur:
        cur.execute("SELECT code, user_id FROM admin_bot.used() u "
                    "WHERE NOT EXISTS (SELECT 1 FROM admin_bot.told t WHERE t.user_id = u.user_id)")
        fresh = cur.fetchall()
    counts = {row[0]: row for row in invites.codes(db)} if fresh else {}
    for code, user in fresh:
        _, done, people, *_ = counts.get(code, (code, "?", "?"))
        say(f"В чате новый человек. Имя для входа: {user[1:].split(':')[0]}\n{link_name(code)}: вошли {done} из {people}.")
        with db, db.cursor() as cur:
            cur.execute("INSERT INTO admin_bot.told VALUES (%s) ON CONFLICT DO NOTHING", (user,))


def attempt(what, action):
    """Ошибку пишет одним словом: в тексте ошибки могут быть адрес с токеном или код."""
    try:
        action()
        return True
    except Exception as error:   # любая: иначе одно странное сообщение роняло бы бота снова и снова
        code = f" {error.code}" if isinstance(error, urllib.error.HTTPError) else ""
        log(f"{what}: {type(error).__name__}{code}")
        return False


def with_database(action):
    db = database()
    try:
        return action(db)
    finally:
        db.close()


class Once:
    """Дело на один раз после запуска. Не вышло – повтор через минуту, потом всё реже, до часа: отказ боту не мешает."""

    def __init__(self, what, action):
        self.what, self.action, self.due, self.wait = what, action, 0, 60

    def step(self):
        if self.due is None or time.time() < self.due:
            return
        if attempt(self.what, self.action):
            self.due = None
        else:
            self.due, self.wait = time.time() + self.wait, min(self.wait * 2, 3600)


def main():
    offset, alive = None, pathlib.Path("/tmp/alive")
    button = Once("кнопка", menu)
    chores = [Once("оформление", profile), button, Once("картинка", lambda: with_database(photo))]
    log("бот запущен")
    api.start(CONFIG, with_database, log)
    while True:
        alive.touch()   # проверка здоровья смотрит только на то, что цикл идёт: сбой Telegram не должен ломать выпуск
        updates = []
        ok = attempt("Telegram", lambda: updates.extend(telegram(
            "getUpdates", timeout=20, offset=offset, allowed_updates=["message", "callback_query"])))
        # Пока владелец не написал боту, Telegram кнопку не поставит. Написал – пробуем сразу.
        if button.due and any(((u.get("message") or {}).get("from") or {}).get("id") == OWNER for u in updates):
            button.due = 0
        for update in updates:
            offset = update["update_id"] + 1
            if not attempt("запрос", lambda: with_database(lambda db: handle(db, update))):
                attempt("Telegram", lambda: say("Не получилось. Попробуйте ещё раз через минуту."))
        if ok:
            for chore in chores:
                chore.step()
        if not attempt("новые люди", lambda: with_database(report)) or not ok:
            time.sleep(10)


if __name__ == "__main__":
    main()
