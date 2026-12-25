#!/usr/bin/env bash
# Поднимает чат целиком в отдельном проекте compose и проверяет его. Рабочий стек не трогает.
#   tests/run.sh           всё: вход, файлы, бренд, админ-бот и его страничка, приглашение, звонок двух браузеров, копия, восстановление
#   KEEP=1 tests/run.sh    не убирать стенд
#   BROWSERS=1 tests/run.sh   вместо всего: чат в Firefox и WebKit, звонок Chromium с Firefox
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
export COMPOSE_PROJECT_NAME=busy-chat-test EDGE_NETWORK=busy-chat-test-edge
export COMPOSE_FILE=docker-compose.yml:docker-compose.test.yml
WORK="$(mktemp -d "${TMPDIR:-/tmp}/busy-chat-test.XXXXXX")"
export BUSY_CHAT_DATA_DIR="${WORK}/data" SERVER_PUBLIC_IP=127.0.0.1 BUSY_CHAT_PUBLIC_HOST=chat.test:8443 BUSY_CHAT_ADMIN_HOST=chat-admin.test:8443
export RESTORE_NO_SUDO=1
export EGRESS_NETWORK=busy-chat-test-egress ADMIN_BOT_TOKEN=123456:test-token ADMIN_BOT_OWNER_ID=777
wipe() { docker run --rm -v "${WORK}:/w" nginx:1.31-alpine sh -c 'rm -rf /w/data*' >/dev/null 2>&1 || true; }
cleanup() {
  code=$?
  if [[ $code -ne 0 ]]; then docker compose logs --tail 40 synapse lk-jwt-service livekit router admin-bot || true; fi
  [[ -n "${KEEP:-}" ]] && { echo "Стенд оставлен: ${WORK}"; exit $code; }
  docker compose --profile '*' down -v --remove-orphans >/dev/null 2>&1 || true
  docker network rm "${EDGE_NETWORK}" "${EGRESS_NETWORK}" >/dev/null 2>&1 || true
  wipe; rm -rf "${WORK}"
  exit $code
}
trap cleanup EXIT
python3 tests/page_api.py & quick=$!   # стенд им не нужен
tests/register-admin.sh
step() { printf '\n== %s (%ss)\n' "$*" "${SECONDS}"; }

tls() {
  mkdir -p "${BUSY_CHAT_DATA_DIR}/tls"
  cp "${WORK}"/tls* "${BUSY_CHAT_DATA_DIR}/tls/"
}
python3 deploy/prepare.py --make-cert chat.test "${WORK}" tls
python3 deploy/prepare.py --make-cert api.telegram.org "${WORK}" tls-telegram

step "Запуск"
docker network create "${EDGE_NETWORK}" >/dev/null
docker network create --internal "${EGRESS_NETWORK}" >/dev/null
tls
python3 deploy/prepare.py
# Порядок как в deploy/deploy.sh.
docker compose up -d --wait --wait-timeout 180 --quiet-pull synapse
scripts/invite.sh setup-bot
docker compose up -d --wait --wait-timeout 180 --quiet-pull
scripts/add-user.sh pavel test-pass-pavel >/dev/null
scripts/add-user.sh maria test-pass-maria >/dev/null

if [[ -n "${BROWSERS:-}" ]]; then
  step "Firefox и WebKit"
  wait "${quick}"
  node tests/browsers.mjs webkit > "${WORK}/webkit.log" 2>&1 & webkit=$!
  node tests/browsers.mjs firefox || { wait "${webkit}" || true; cat "${WORK}/webkit.log"; exit 1; }
  wait "${webkit}" || { cat "${WORK}/webkit.log"; exit 1; }
  cat "${WORK}/webkit.log"
  step "Звонок Chromium с Firefox"; SECOND=firefox node tests/call.mjs
  exit 0
fi

step "Сервер, файлы, пропуск в звонок"
python3 tests/api.py before "${WORK}/state.json"
step "Бренд и страничка админ-бота"
wait "${quick}"
node tests/page.mjs > "${WORK}/page.log" 2>&1 & page=$!   # друг другу не мешают
node tests/brand.mjs || { wait "${page}" || true; cat "${WORK}/page.log"; exit 1; }
wait "${page}" || { cat "${WORK}/page.log"; exit 1; }
cat "${WORK}/page.log"
node tests/page.mjs off
step "Админ-бот"; node tests/bot.mjs
step "Приглашение по коду; люди, состояние и замерший LiveKit"
node tests/people.mjs > "${WORK}/people.log" 2>&1 & people=$!
node tests/invite.mjs || { wait "${people}" || true; cat "${WORK}/people.log"; exit 1; }
wait "${people}" || { cat "${WORK}/people.log"; exit 1; }
cat "${WORK}/people.log"
if [[ -z "${SKIP_CALL:-}" ]]; then step "Звонок двух браузеров"; node tests/call.mjs; fi

step "Копия"
backup() { STACK_DIR="${PWD}" SYNC_DIR="${WORK}/sync" bash infra/scheduled-tasks/backup-to-drive-sync.sh; }
python3 tests/api.py say "${WORK}/state.json" "до полной копии"
backup
python3 tests/api.py say "${WORK}/state.json" "только в изменениях"
sleep 1; backup
sleep 1; KEEP_COUNT=1 backup   # старые копии уходят, нужный им полный снимок остаётся
ls -l "${WORK}/sync/backups"
grep -Eq '"time": [0-9]{10}, "bytes": [1-9]' <<< "$(docker compose exec -T admin-bot cat /config/backup.json)" || { echo "Бот не знает о копии" >&2; exit 1; }
full="$(find "${WORK}/sync/backups" -name '*.full.zst' -printf '%s')"
part="$(find "${WORK}/sync/backups" -name '*.from-*' -printf '%s')"
[[ -n "${full}" && -n "${part}" && "${part}" -lt $((full / 2)) ]] || { echo "Копия изменений не меньше полной" >&2; exit 1; }

step "Восстановление на пустом месте, без токена бота"
unset ADMIN_BOT_TOKEN ADMIN_BOT_OWNER_ID
docker compose down >/dev/null 2>&1
mv "${BUSY_CHAT_DATA_DIR}" "${WORK}/data-old"
# restore поднимает и стенд с TLS: его файлы кладём заранее, как другой сервис.
sed "s#\${BUSY_CHAT_DATA_DIR}/tls#${WORK}/data-old/tls#g" docker-compose.test.yml > "${WORK}/restored.yml"
sed -i "s#\./tests/#${PWD}/tests/#" "${WORK}/restored.yml"
COMPOSE_FILE="docker-compose.yml:${WORK}/restored.yml" deploy/restore.sh --from "${WORK}/sync"
python3 tests/api.py after "${WORK}/state.json"
[[ "$(docker compose ps --services)" != *admin-bot* ]] || { echo "Бот запущен без токена" >&2; exit 1; }
if COMPOSE_FILE="docker-compose.yml:${WORK}/restored.yml" deploy/restore.sh --from "${WORK}/sync" 2>/dev/null; then
  echo "restore.sh не должен молча заменять живые данные" >&2; exit 1
fi
step "После переезда включаем бота, как deploy.sh"
export ADMIN_BOT_TOKEN=123456:test-token ADMIN_BOT_OWNER_ID=777
(
  export COMPOSE_FILE="docker-compose.yml:${WORK}/restored.yml"
  python3 deploy/prepare.py
  docker compose up -d --wait --wait-timeout 180
  scripts/invite.sh setup-bot
  # Роли в копии нет, её права должен вернуть setup-bot: всё, что бот делает в базе, под его же ролью.
  docker compose exec -T admin-bot python -B - <<'PY'
import sys
sys.path.insert(0, "/app")
import bot, invites
code, _ = bot.with_database(lambda db: invites.create(db, 1, 1))
assert bot.with_database(lambda db: any(row[0] == code for row in invites.codes(db)))
assert bot.with_database(lambda db: invites.close(db, code))
bot.with_database(bot.photo)
def used(db):
    with db.cursor() as cur:
        cur.execute("SELECT count(*) FROM admin_bot.used()")
        cur.execute("INSERT INTO admin_bot.told VALUES ('@move:test')")
bot.with_database(used)
import api
page = api.Api(bot.CONFIG, bot.with_database, print)
assert len(page.people({})["people"]) >= 2 and page.password({"name": "pavel"})["password"]
PY
  grep -q true <<< "$(docker compose exec -T router wget -qO- http://admin-bot:8080/api/health)"
)
echo "ok   бот и страничка работают на восстановленной базе"
step "Всё прошло"
