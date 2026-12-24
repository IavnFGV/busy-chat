"""Телеграм-бот приглашений. Отвечает только владельцу в личке, остальным молчит.

Настройки – /config/bot.json, их пишет deploy/prepare.py. В журнал не попадают ни токен, ни коды, ни имена.
"""
import json
import pathlib
import time
import urllib.error
import urllib.request

import psycopg2

import invites

CONFIG = json.loads(pathlib.Path("/config/bot.json").read_text())
OWNER = int(CONFIG["owner"])
ONE, FAMILY, LIST = "Добавить человека", "Приглашение на семью", "Действующие коды"
KEYBOARD = {"keyboard": [[{"text": ONE}], [{"text": FAMILY}, {"text": LIST}]], "resize_keyboard": True}
HELP = (f"«{ONE}» – приглашение для одного. «{FAMILY}» – одно на {invites.PEOPLE} человек. "
        "Бот пришлёт сообщение, его надо переслать.\n"
        "Когда по коду кто-то зарегистрируется, бот напишет, какое имя он выбрал.")


def log(message):
    print(time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), message, flush=True)


def telegram(method, **payload):
    request = urllib.request.Request(f"https://api.telegram.org/bot{CONFIG['token']}/{method}",
                                     json.dumps(payload).encode(), {"Content-Type": "application/json"})
    with urllib.request.urlopen(request, timeout=40) as response:
        return json.load(response)["result"]


def say(text, markup=None):
    telegram("sendMessage", chat_id=OWNER, text=text, reply_markup=markup or KEYBOARD,
             link_preview_options={"is_disabled": True})


def database():
    return psycopg2.connect(host="postgres", user="invite_bot", password=CONFIG["db_password"], dbname="synapse",
                            connect_timeout=5)


def off_button(code):
    return {"inline_keyboard": [[{"text": f"Отключить {code}", "callback_data": f"off:{code}"}]]}


def invite(db, people):
    code, last = invites.create(db, people)
    say(invites.text(CONFIG["address"], code, last))   # отдельно, чтобы переслать без лишнего
    say(f"Перешлите сообщение выше. Людей: {people}, код действует по {last}.", off_button(code))


def active(db):
    rows = [row for row in invites.codes(db) if row[4] not in ("закрыт", "использован")]
    if not rows:
        say("Действующих кодов нет.")
    for code, done, people, last, state in rows[:20]:
        say(f"{code}\nИспользован: {done} из {people}, {last}, {state}.", off_button(code))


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
        say(f"Код {code} закрыт. Кто уже зарегистрировался, остаётся в чате." if done else "Такого кода нет.")
        return
    text = (message.get("text") or "").strip().lower().lstrip("/")
    if "семь" in text or "семей" in text:
        invite(db, invites.PEOPLE)
    elif text.startswith(("добав", "add")):
        invite(db, 1)
    elif text.startswith(("спис", "код", "list", LIST.lower())):
        active(db)
    else:
        say(HELP)


def report(db):
    """Говорит владельцу, кто вошёл по коду. Помечает после отправки: лучше сказать дважды, чем ни разу."""
    with db, db.cursor() as cur:
        cur.execute("SELECT code, user_id FROM invite_bot.used() u "
                    "WHERE NOT EXISTS (SELECT 1 FROM invite_bot.told t WHERE t.user_id = u.user_id)")
        fresh = cur.fetchall()
    counts = {row[0]: row for row in invites.codes(db)} if fresh else {}
    for code, user in fresh:
        _, done, people, *_ = counts.get(code, (code, "?", "?"))
        say(f"По приглашению зарегистрировались. Имя: {user[1:].split(':')[0]}\nКод {code}, использован: {done} из {people}.")
        with db, db.cursor() as cur:
            cur.execute("INSERT INTO invite_bot.told VALUES (%s) ON CONFLICT DO NOTHING", (user,))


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
        action(db)
    finally:
        db.close()


def main():
    offset, alive = None, pathlib.Path("/tmp/alive")
    log("бот запущен")
    while True:
        alive.touch()   # проверка здоровья смотрит только на то, что цикл идёт: сбой Telegram не должен ломать выпуск
        updates = []
        ok = attempt("Telegram", lambda: updates.extend(telegram(
            "getUpdates", timeout=20, offset=offset, allowed_updates=["message", "callback_query"])))
        for update in updates:
            offset = update["update_id"] + 1
            if not attempt("запрос", lambda: with_database(lambda db: handle(db, update))):
                attempt("Telegram", lambda: say("Не получилось. Попробуйте ещё раз через минуту."))
        if not attempt("новые люди", lambda: with_database(report)) or not ok:
            time.sleep(10)


if __name__ == "__main__":
    main()
