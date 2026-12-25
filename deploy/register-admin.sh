#!/usr/bin/env bash
# Адрес странички админ-бота. Не вышло – предупреждает и выходит с нулём: чат уже выпущен, бот отвечает и без странички.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
REGISTER="${REGISTER_HELPER:-/usr/local/bin/infra-vps-register}"
CARD="${HOST_SERVICE_REGISTRY_DIR:-/srv/service-registry.d}/busy-chat-admin.env"

known=""
[[ ! -e "${CARD}" ]] || known=1
# --skip-tasks: ночную копию уже зарегистрировала карточка чата, вторая не нужна.
if ! sudo "${REGISTER}" --card "${PWD}/infra/admin.env" --service-dir "${PWD}" --skip-tasks; then
  echo "ВНИМАНИЕ: адрес странички админ-бота не зарегистрирован, чат выпущен. Следующий выпуск попробует снова." >&2
  # Карточка, которая ни разу не заработала, сорвала бы регистрацию всех остальных сервисов: infra-vps применяет их вместе.
  if [[ -z "${known}" ]]; then sudo rm -f "${CARD}"; fi
fi
