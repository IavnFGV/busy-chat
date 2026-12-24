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
from datetime import datetime, timedelta, timezone

PEOPLE, DAYS = 5, 7
TEXT = """Приглашаю в наш семейный чат «Незабудка».

1. Откройте в браузере: {address}/#/register
2. Придумайте имя пользователя и пароль, запишите их.
   Имя – маленькими латинскими буквами, например maria. Потом его не изменить.
   А то, как вас видят в чате, можно менять когда угодно.
3. Введите код вместе с дефисами: {code}

На компьютере вы уже в чате. На телефоне осталось:
4. Установите из магазина приложение Element X, нажмите «Войти».
5. Введите сервер: {server}
6. Войдите с именем и паролем из пункта 2.
   «Создать аккаунт» в приложении не нажимайте: там это не сработает.

Когда предложат сохранить ключ восстановления, сохраните его: без него старые сообщения можно потерять.
Код действует по {last}."""


def text(address, code, last):
    return TEXT.format(address=address, server=address.removeprefix("https://"), code=code, last=last)


def bot_password(postgres_password):
    """Пароль роли бота в базе. Выводится из пароля базы: ещё один секрет хранить и переносить не нужно."""
    return hmac.new(postgres_password.strip().encode(), b"invite-bot", hashlib.sha256).hexdigest()


def normal(code):
    """Код в том виде, в каком он лежит в базе, или None."""
    digits = re.sub(r"[\s-]", "", code)
    return "-".join(re.findall("....", digits)) if re.fullmatch(r"[0-9]{16}", digits) else None


def create(db, people=PEOPLE, days=DAYS):
    # 16 случайных цифр – 53 бита. Только цифры: их не спутать, и не важны раскладка и заглавные буквы.
    code = "-".join(f"{secrets.randbelow(10 ** 4):04}" for _ in range(4))
    last = datetime.now(timezone.utc).date() + timedelta(days=days)
    end = datetime(last.year, last.month, last.day, tzinfo=timezone.utc) + timedelta(days=1)
    with db, db.cursor() as cur:
        cur.execute("INSERT INTO registration_tokens (token, uses_allowed, pending, completed, expiry_time) "
                    "VALUES (%s, %s, 0, 0, %s)", (code, people, int(end.timestamp()) * 1000))
    return code, f"{last:%d.%m.%Y}"


def close(db, code):
    """Закрываем сроком. uses_allowed = 0 нельзя: Synapse 1.167 считает ноль «без предела». Удалять тоже нельзя:
    у того, кто как раз регистрируется, запрос сломается на середине."""
    with db, db.cursor() as cur:
        cur.execute("UPDATE registration_tokens SET expiry_time = least(expiry_time, "
                    "(extract(epoch FROM now()) * 1000)::bigint - 1) WHERE token = %s", (code,))
        return cur.rowcount == 1


def codes(db):
    """[(код, сколько вошло, на сколько человек, последний день, состояние)], сначала новые."""
    now, out = datetime.now(timezone.utc).timestamp() * 1000, []
    with db, db.cursor() as cur:
        cur.execute("SELECT token, completed, pending, uses_allowed, expiry_time FROM registration_tokens "
                    "ORDER BY expiry_time DESC NULLS FIRST, token")
        for code, done, pending, people, end in cur.fetchall():
            state = ("закрыт" if end and end < now else "использован" if people and done >= people
                     else "занят: кто-то регистрируется" if people and done + pending >= people else "действует")
            last = f"по {datetime.fromtimestamp(end / 1000 - 1, timezone.utc):%d.%m.%Y}" if end else "без срока"
            out.append((code, done, people or "∞", last, state))
    return out


SETUP = """
CREATE SCHEMA IF NOT EXISTS invite_bot;
CREATE TABLE IF NOT EXISTS invite_bot.told (user_id text PRIMARY KEY);
-- Кто по какому коду вошёл. Сама таблица сессий боту закрыта: в ней хэши паролей.
-- Функция, а не VIEW: VIEW не дал бы Synapse менять свою таблицу при обновлении.
CREATE OR REPLACE FUNCTION invite_bot.used() RETURNS TABLE (code text, user_id text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT s.d->>'m.login.registration_token', s.d->>'registered_user_id'
    FROM (SELECT serverdict::jsonb AS d FROM public.ui_auth_sessions) s
    WHERE s.d ? 'm.login.registration_token' AND s.d ? 'registered_user_id' $$;
REVOKE ALL ON FUNCTION invite_bot.used() FROM PUBLIC;
GRANT USAGE ON SCHEMA invite_bot TO invite_bot;
GRANT EXECUTE ON FUNCTION invite_bot.used() TO invite_bot;
GRANT SELECT, INSERT ON invite_bot.told TO invite_bot;
GRANT SELECT, INSERT, UPDATE (expiry_time) ON public.registration_tokens TO invite_bot;
"""


def setup(db, password):
    """Роль бота: только коды и «кто вошёл». Повторный запуск безопасен, deploy/deploy.sh делает его каждый раз."""
    with db, db.cursor() as cur:
        cur.execute("SELECT 1 FROM pg_roles WHERE rolname = 'invite_bot'")
        if not cur.fetchone():
            cur.execute("CREATE ROLE invite_bot")
        cur.execute("ALTER ROLE invite_bot WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS "
                    "CONNECTION LIMIT 4 PASSWORD %s", (password,))
        cur.execute(SETUP)


def cli(args):
    import psycopg2
    import yaml
    usage = ("scripts/invite.sh [людей] [дней]   новый код, по умолчанию 5 человек и 7 дней\n"
             "scripts/invite.sh list             все коды: сколько использовано и до какого числа\n"
             "scripts/invite.sh off <код>        закрыть код")
    config = yaml.safe_load(open("/config/homeserver.yaml"))
    base = config["database"]["args"]
    db = psycopg2.connect(host=base["host"], user=base["user"], password=base["password"], dbname=base["dbname"])
    if args == ["list"]:
        rows = codes(db)
        print("Код | Использован | Срок | Состояние" if rows else "Кодов нет.")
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
        code, last = create(db, people, days)
        print(f"Код готов, людей: {people}, действует по {last}. Закрыть раньше: scripts/invite.sh off {code}\n"
              f"Отправьте родным всё, что ниже черты.\n{'-' * 40}")
        print(text(config["public_baseurl"].rstrip("/"), code, last))
    else:
        sys.exit(usage)


if __name__ == "__main__":
    cli(sys.argv[1:])
