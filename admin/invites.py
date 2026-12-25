"""Коды приглашений: создать, показать, закрыть. Общая часть scripts/invite.sh и бота (bot.py).

Почему прямо в базу: админскому API Synapse нужен постоянный администратор и его ключ доступа, а это ещё один секрет.
Таблица registration_tokens простая, Synapse читает её без кэша, а tests/invite.mjs проверит её с каждой новой версией.
Работает в образе Synapse: там уже есть Python и psycopg2.
"""
import hashlib
import hmac
import re
import secrets
import sys
import time

PEOPLE, DAYS = 1, 1          # обычное приглашение: один человек, ровно 24 часа
FAMILY, FAMILY_DAYS = 5, 7   # на семью
HELLO = "Приглашаю в наш семейный чат Forget-me-not. Это как Telegram, только свой, для семьи. Откройте ссылку, придумайте имя и пароль"


def count(n, one, few, many):
    return f"{n} {many if 11 <= n % 100 <= 14 else one if n % 10 == 1 else few if 2 <= n % 10 <= 4 else many}"


def scope(people):
    return "на " + count(people, "человека", "человека", "человек")


def term(days):
    return "сутки" if days == 1 else count(days, "день", "дня", "дней")


def link(address, code, end):
    """Код и срок стоят после «#»: эту часть адреса браузер на сервер не отправляет, и в журналы она не попадает."""
    return f"{address}/invite/#{code}-{end}"


def text(address, code, end, people, days):
    return f"{HELLO}:\n{link(address, code, end)}\n\nСсылка {scope(people)}, действует {term(days)}."


def about(people, days):
    return f"действует {term(days)}, " + ("для одного человека" if people == 1 else scope(people))


def share(people, days):
    """Слова для «Отправить» в Telegram: ссылку он ставит перед ними сам."""
    return f"{HELLO}. Ссылка {about(people, days)}."


def bot_password(postgres_password):
    """Пароль роли бота в базе. Выводится из пароля базы: ещё один секрет хранить и переносить не нужно."""
    return hmac.new(postgres_password.strip().encode(), b"admin-bot", hashlib.sha256).hexdigest()


def accounts_key(postgres_password):
    """Ключ к трём действиям с аккаунтами: synapse/family_accounts.py."""
    return hmac.new(postgres_password.strip().encode(), b"accounts", hashlib.sha256).hexdigest()


def normal(code):
    """Код в том виде, в каком он лежит в базе, или None. Понимает и ссылку целиком."""
    digits = re.sub(r"[\s-]", "", re.sub(r"^.*#((?:\d{4}-){3}\d{4})-\d+$", r"\1", code.strip()))
    return "-".join(re.findall("....", digits)) if re.fullmatch(r"[0-9]{16}", digits) else None


def create(db, people=PEOPLE, days=DAYS):
    # 16 случайных цифр – 53 бита. Только цифры: их не спутать, и не важны раскладка и заглавные буквы.
    code = "-".join(f"{secrets.randbelow(10 ** 4):04}" for _ in range(4))
    end = int(time.time()) + days * 24 * 3600
    with db, db.cursor() as cur:
        cur.execute("INSERT INTO registration_tokens (token, uses_allowed, pending, completed, expiry_time) "
                    "VALUES (%s, %s, 0, 0, %s)", (code, people, end * 1000))
    return code, end


def close(db, code):
    """Закрываем сроком. uses_allowed = 0 нельзя: Synapse 1.167 считает ноль «без предела». Удалять тоже нельзя:
    у того, кто как раз регистрируется, запрос сломается на середине."""
    with db, db.cursor() as cur:
        cur.execute("UPDATE registration_tokens SET expiry_time = least(expiry_time, "
                    "(extract(epoch FROM now()) * 1000)::bigint - 1) WHERE token = %s", (code,))
        return cur.rowcount == 1


def left(hours):
    """Остаток, а не дата: ему не нужен часовой пояс. Точное время в своём поясе человек видит на странице приглашения."""
    if hours is None:
        return "без срока"
    if hours <= 0:
        return "срок вышел"
    return ("осталось меньше часа" if hours < 1 else f"осталось {round(hours)} ч" if hours < 48
            else f"осталось {count(round(hours / 24), 'день', 'дня', 'дней')}")


def codes(db):
    """[(код, сколько вошло, на сколько человек, сколько осталось, состояние)], сначала новые."""
    now, out = time.time() * 1000, []
    with db, db.cursor() as cur:
        cur.execute("SELECT token, completed, pending, uses_allowed, expiry_time FROM registration_tokens "
                    "ORDER BY expiry_time DESC NULLS FIRST, token")
        for code, done, pending, people, end in cur.fetchall():
            state = ("закрыт" if end and end < now else "использован" if people and done >= people
                     else "занят: кто-то регистрируется" if people and done + pending >= people else "действует")
            out.append((code, done, people or "∞", left(end and (end - now) / 3600000), state))
    return out


SETUP = """
CREATE SCHEMA IF NOT EXISTS admin_bot;
CREATE TABLE IF NOT EXISTS admin_bot.told (user_id text PRIMARY KEY);
-- Что бот уже сделал один раз, например какую картинку себе поставил.
CREATE TABLE IF NOT EXISTS admin_bot.marks (name text PRIMARY KEY, value text NOT NULL);
-- Кто по какому коду вошёл. Сама таблица сессий боту закрыта: в ней хэши паролей.
-- Функция, а не VIEW: VIEW не дал бы Synapse менять свою таблицу при обновлении.
CREATE OR REPLACE FUNCTION admin_bot.used() RETURNS TABLE (code text, user_id text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT s.d->>'m.login.registration_token', s.d->>'registered_user_id'
    FROM (SELECT serverdict::jsonb AS d FROM public.ui_auth_sessions) s
    WHERE s.d ? 'm.login.registration_token' AND s.d ? 'registered_user_id' $$;
REVOKE ALL ON FUNCTION admin_bot.used() FROM PUBLIC;
-- Люди и их устройства. Только то, что показывает страничка: ни паролей, ни адресов, ни ключей.
CREATE OR REPLACE FUNCTION admin_bot.people() RETURNS TABLE (user_id text, shown text, created bigint, devices jsonb)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT u.name, p.displayname, u.creation_ts,
      (SELECT coalesce(jsonb_agg(jsonb_build_object('id', d.device_id, 'name', d.display_name, 'seen', d.last_seen / 1000)
         ORDER BY d.last_seen DESC NULLS LAST, d.device_id), '[]') FROM public.devices d WHERE d.user_id = u.name AND NOT d.hidden)
    FROM public.users u LEFT JOIN public.profiles p ON p.full_user_id = u.name
    WHERE u.deactivated = 0 AND u.is_guest = 0 AND u.appservice_id IS NULL AND u.user_type IS NULL ORDER BY u.creation_ts, u.name $$;
REVOKE ALL ON FUNCTION admin_bot.people() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION admin_bot.people() TO admin_bot;
GRANT USAGE ON SCHEMA admin_bot TO admin_bot;
GRANT EXECUTE ON FUNCTION admin_bot.used() TO admin_bot;
GRANT SELECT, INSERT ON admin_bot.told TO admin_bot;
GRANT SELECT, INSERT, UPDATE ON admin_bot.marks TO admin_bot;
GRANT SELECT, INSERT, UPDATE (expiry_time) ON public.registration_tokens TO admin_bot;
"""


def setup(db, password):
    """Роль бота: коды, «кто вошёл», люди и их устройства. Повторный запуск безопасен, deploy/deploy.sh делает его каждый раз."""
    with db, db.cursor() as cur:
        cur.execute("SELECT 1 FROM pg_roles WHERE rolname = 'admin_bot'")
        if not cur.fetchone():
            cur.execute("CREATE ROLE admin_bot")
        cur.execute("ALTER ROLE admin_bot WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS "
                    "CONNECTION LIMIT 4 PASSWORD %s", (password,))
        cur.execute(SETUP)


def cli(args):
    import psycopg2
    import yaml
    usage = ("scripts/invite.sh [людей] [дней]   новая ссылка, по умолчанию на 1 человека и сутки\n"
             "scripts/invite.sh list             все коды: сколько вошло и сколько осталось\n"
             "scripts/invite.sh off <код>        закрыть код или ссылку")
    config = yaml.safe_load(open("/config/homeserver.yaml"))
    base = config["database"]["args"]
    db = psycopg2.connect(host=base["host"], user=base["user"], password=base["password"], dbname=base["dbname"])
    if args == ["list"]:
        rows = codes(db)
        print("Код | Вошли | Срок | Состояние" if rows else "Кодов нет.")
        for code, done, people, last, state in rows:
            print(f"{code} | {done} из {people} | {last} | {state}")
    elif args == ["setup-bot"]:
        setup(db, bot_password(base["password"]))
    elif len(args) == 2 and args[0] == "off":
        code = normal(args[1])
        if not code:
            sys.exit("Код – это 16 цифр, например 1234-5678-9012-3456")
        if not close(db, code):
            sys.exit(f"Такого кода нет: {code}")
        print(f"Код {code} закрыт. Кто уже зарегистрировался, остаётся в чате.")
    elif len(args) <= 2 and all(re.fullmatch(r"[1-9][0-9]{0,2}", a) for a in args):
        people, days = [int(a) for a in args] + [PEOPLE, DAYS][len(args):]
        code, end = create(db, people, days)
        print(f"Закрыть раньше: scripts/invite.sh off {code}\nОтправьте всё, что ниже черты.\n{'-' * 40}")
        print(text(config["public_baseurl"].rstrip("/"), code, end, people, days))
    else:
        sys.exit(usage)


if __name__ == "__main__":
    cli(sys.argv[1:])
