#!/usr/bin/env bash
# Складывает копию чата в папку, которую infra-vps отправляет на Google Drive:
# база (раз в неделю целиком, в остальные ночи только изменения), вложения (только новые), ключи сервера.
set -euo pipefail
STACK_DIR="${STACK_DIR:-/opt/dockge/stacks/busy-chat}"
DATA_DIR="${BUSY_CHAT_DATA_DIR:-/srv/services/busy-chat}"
SYNC_DIR="${SYNC_DIR:-/srv/drive-sync/services/busy-chat}"
KEEP_COUNT="${KEEP_COUNT:-7}"
FULL_DAYS="${FULL_DAYS:-7}"
log() { printf '[%s] %s\n' "$(date -u '+%Y-%m-%dT%H:%M:%SZ')" "$*"; }

umask 077
cd "${STACK_DIR}"
mkdir -p "${DATA_DIR}/backups" "${SYNC_DIR}/backups" "${SYNC_DIR}/media" "${SYNC_DIR}/secrets"
WORK="$(mktemp -d "${DATA_DIR}/backups/.work.XXXXXX")"
trap 'rm -rf "${WORK}"' EXIT
STORE="${SYNC_DIR}/backups"
IMAGE="$(docker compose config --images postgres)"
# zstd из образа PostgreSQL: на сервере ставить ничего не нужно.
pack() { docker run --rm --network none --user "$(id -u):$(id -g)" -v "${WORK}:/w" -w /w --entrypoint zstd "${IMAGE}" -q "$@"; }

# Одноразовые ключи шифрования нельзя выдавать второй раз, поэтому в копию они не идут
# (так велит документация Synapse); телефоны пришлют новые.
# Без сжатия (-Z0): иначе одинаковые данные не узнать и разница получится во всю базу.
docker compose exec -T postgres pg_dump -h 127.0.0.1 -U synapse -d synapse -Fc -Z0 \
  --exclude-table-data=e2e_one_time_keys_json > "${WORK}/new"
docker compose exec -T postgres pg_restore --list < "${WORK}/new" > /dev/null   # архив читается

# Раз в FULL_DAYS дней – полный снимок, в остальные ночи – только разница с ним.
# Имена: synapse-<время>.full.zst и synapse-<время>.from-<время полного>.zst
now="$(date -u +%Y%m%dT%H%M%SZ)"
full="$(find "${STORE}" -maxdepth 1 -name 'synapse-*.full.zst' -mtime "-${FULL_DAYS}" | sort | tail -n 1)"
if [[ -n "${full}" ]]; then
  cp "${full}" "${WORK}/base.zst"
  pack -d base.zst -o base
  base_time="$(basename "${full}" .full.zst)"
  name="synapse-${now}.from-${base_time#synapse-}.zst"
  pack --long=31 --patch-from=base new -o out
  pack -d --long=31 --patch-from=base out -o check
else
  name="synapse-${now}.full.zst"
  pack new -o out
  pack -d out -o check
fi
cmp "${WORK}/new" "${WORK}/check"   # копия точно разворачивается обратно
chmod 600 "${WORK}/out"
mv "${WORK}/out" "${STORE}/${name}"

rsync -a --delete "${DATA_DIR}/secrets/" "${SYNC_DIR}/secrets/"
# После базы: файлов в копии не меньше, чем упомянуто в базе.
rsync -a --delete --link-dest="${DATA_DIR}/media" "${DATA_DIR}/media/" "${SYNC_DIR}/media/"

# Остаются последние KEEP_COUNT копий и полные снимки, без которых их не развернуть.
mapfile -t copies < <(find "${STORE}" -maxdepth 1 -name 'synapse-*.zst' -printf '%f\n' | sort -r)
keep=" "
for copy in "${copies[@]:0:KEEP_COUNT}"; do
  keep+="${copy} "
  if [[ "${copy}" == *.from-* ]]; then from="${copy#*.from-}"; keep+="synapse-${from%.zst}.full.zst "; fi
done
for copy in "${copies[@]}"; do
  [[ "${keep}" == *" ${copy} "* ]] || rm -f "${STORE:?}/${copy}"
done
# Для раздела «Состояние» админ-бота: самих копий бот не видит, в них ключи и вся база.
state="${DATA_DIR}/config/admin-bot/backup.json"
if [[ -d "${state%/*}" ]]; then
  printf '{"time": %s, "bytes": %s}\n' "$(date +%s)" "$(stat -c %s "${STORE}/${name}")" > "${state}.new"
  mv "${state}.new" "${state}"
fi
log "backup ${name} $(stat -c %s "${STORE}/${name}") bytes of $(stat -c %s "${WORK}/new"), media $(du -sh "${SYNC_DIR}/media" | cut -f1)"
