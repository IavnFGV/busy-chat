#!/usr/bin/env bash
# Заводит человека: scripts/add-user.sh maria   (пароль придумает сам и покажет один раз)
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
name="${1:?Имя латиницей, например: scripts/add-user.sh maria}"
[[ "${name}" =~ ^[a-z0-9._-]+$ ]] || { echo "Имя: только a-z, 0-9, точка, дефис, _" >&2; exit 2; }
password="${2:-$(openssl rand -base64 15 | tr '+/' 'xy')}"
docker compose exec -T synapse register_new_matrix_user -c /config/homeserver.yaml \
  -u "${name}" -p "${password}" --no-admin http://127.0.0.1:8008 >/dev/null
echo "Имя:    ${name}"
echo "Пароль: ${password}"
