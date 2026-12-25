#!/usr/bin/env bash
# Приглашение в чат одной ссылкой. Запускать на сервере, из любого каталога.
#   scripts/invite.sh              ссылка на 1 человека и сутки
#   scripts/invite.sh 5 7          на 5 человек и 7 дней
#   scripts/invite.sh list         все коды: сколько вошло и сколько осталось
#   scripts/invite.sh off <код>    закрыть код или ссылку
# Работает внутри контейнера synapse: там есть Python, доступ к базе и адрес чата.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
exec docker compose exec -T synapse python - "$@" < invites/invites.py
