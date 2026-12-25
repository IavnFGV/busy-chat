#!/usr/bin/env bash
# Ставит или обновляет чат на сервере. Запускает CI, можно и руками из каталога стека.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
DATA_DIR="${BUSY_CHAT_DATA_DIR:-/srv/services/busy-chat}"
REGISTER="${REGISTER_HELPER:-/usr/local/bin/infra-vps-register}"

sudo install -d -o "$(id -u)" -g "$(id -g)" -m 0711 "${DATA_DIR}"
sudo install -d -o "$(id -u)" -g "$(id -g)" -m 0755 /srv/drive-sync/services/busy-chat
python3 deploy/prepare.py
docker network inspect edge >/dev/null 2>&1 || docker network create edge
docker compose pull --quiet
docker compose up -d --remove-orphans --wait --wait-timeout 240
bot=""
if [[ "$(docker compose config --services)" == *admin-bot* ]]; then
  bot=1
  scripts/invite.sh setup-bot   # роль в базе; бот её дождётся
else
  docker compose --profile admin-bot stop admin-bot   # токен убрали: прежний контейнер сам не остановится
fi
# Стек уже отвечает в сети edge: nginx не примет настройку, пока имя не разрешается.
sudo "${REGISTER}" --card "${PWD}/infra/service.env" --service-dir "${PWD}"
if [[ -n "${bot}" ]]; then deploy/register-admin.sh; fi
docker compose ps
