#!/usr/bin/env bash
# Восстанавливает чат из копии: база, вложения, ключи сервера.
#   deploy/restore.sh [--from /srv/drive-sync/services/busy-chat] [--dump файл] [--replace]
# --replace: данные уже есть; они не удаляются, а отодвигаются в <данные>.replaced-<время>.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
DATA_DIR="${BUSY_CHAT_DATA_DIR:-/srv/services/busy-chat}"
FROM="/srv/drive-sync/services/busy-chat"; DUMP=""; BASE=""; REPLACE=false
while [[ $# -gt 0 ]]; do
  case "$1" in
    --from) FROM="${2:?}"; shift 2 ;;
    --dump) DUMP="${2:?}"; shift 2 ;;
    --replace) REPLACE=true; shift ;;
    *) echo "Неизвестный параметр: $1" >&2; exit 2 ;;
  esac
done
export BUSY_CHAT_DATA_DIR="${DATA_DIR}"
# Под sudo владельцем остаётся тот, кто его вызвал.
OWNER="${SUDO_UID:-$(id -u)}:${SUDO_GID:-$(id -g)}"
SUDO=(); [[ "${EUID}" -eq 0 ]] || SUDO=(sudo)
[[ -n "${RESTORE_NO_SUDO:-}" ]] && SUDO=()

[[ -n "${DUMP}" ]] || DUMP="$(find "${FROM}/backups" -maxdepth 1 -name 'synapse-*.zst' 2>/dev/null | sort | tail -n 1)"
[[ -s "${DUMP}" ]] || { echo "Нет копии базы в ${FROM}/backups" >&2; exit 1; }
[[ -s "${FROM}/secrets/signing.key" ]] || { echo "Нет ключей сервера в ${FROM}/secrets" >&2; exit 1; }
if [[ "${DUMP}" == *.from-* ]]; then
  from="${DUMP##*.from-}"
  BASE="$(dirname "${DUMP}")/synapse-${from%.zst}.full.zst"
  [[ -s "${BASE}" ]] || { echo "Нет полного снимка ${BASE}: без него изменения не развернуть" >&2; exit 1; }
fi
echo "Восстанавливаю из ${DUMP}"

if [[ -e "${DATA_DIR}/postgres" || -e "${DATA_DIR}/secrets" ]]; then
  if [[ "${REPLACE}" != true ]]; then
    echo "В ${DATA_DIR} уже есть данные. Добавьте --replace: они будут отодвинуты в сторону, не удалены." >&2
    exit 1
  fi
  docker compose down
  old="${DATA_DIR}.replaced-$(date -u +%Y%m%dT%H%M%SZ)"
  "${SUDO[@]}" mv "${DATA_DIR}" "${old}"
  echo "Прежние данные: ${old}"
fi
"${SUDO[@]}" install -d -o "${OWNER%:*}" -g "${OWNER#*:}" -m 0711 "${DATA_DIR}"
"${SUDO[@]}" rsync -a "${FROM}/secrets/" "${DATA_DIR}/secrets/"
"${SUDO[@]}" install -d "${DATA_DIR}/media"
if [[ -d "${FROM}/media" ]]; then
  # Жёсткие ссылки: копия и рабочие файлы не занимают место дважды.
  "${SUDO[@]}" rsync -a --link-dest="$(realpath "${FROM}/media")" "${FROM}/media/" "${DATA_DIR}/media/"
fi
"${SUDO[@]}" chown -R "${OWNER}" "${DATA_DIR}"
"${SUDO[@]}" chmod 700 "${DATA_DIR}/secrets"

python3 deploy/prepare.py
docker network inspect "${EDGE_NETWORK:-edge}" >/dev/null 2>&1 || docker network create "${EDGE_NETWORK:-edge}"
docker compose up -d --wait --wait-timeout 120 postgres
# Права бота приглашений (--no-privileges) вернёт deploy/deploy.sh: на новом месте его роли ещё нет.
# Разворачиваем до запуска Synapse: полный снимок, поверх него изменения.
WORK="$(mktemp -d "${DATA_DIR}/.restore.XXXXXX")"
trap 'rm -rf "${WORK}"' EXIT
IMAGE="$(docker compose config --images postgres)"
unpack() { docker run --rm --network none --user "$(id -u):$(id -g)" -v "${WORK}:/w" -w /w --entrypoint zstd "${IMAGE}" -q -d "$@"; }
"${SUDO[@]}" cat "${DUMP}" > "${WORK}/copy.zst"
if [[ -n "${BASE:-}" ]]; then
  "${SUDO[@]}" cat "${BASE}" > "${WORK}/base.zst"
  unpack base.zst -o base
  unpack --long=31 --patch-from=base copy.zst -o dump
else
  unpack copy.zst -o dump
fi
docker compose exec -T postgres pg_restore -h 127.0.0.1 -U synapse -d synapse --no-owner --no-privileges --exit-on-error < "${WORK}/dump"
docker compose up -d --wait --wait-timeout 240
echo "Готово. На новом сервере осталось: deploy/deploy.sh (адрес и сертификат)."
