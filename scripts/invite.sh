#!/usr/bin/env bash
# Приглашение в чат по коду. Запускать на сервере, из любого каталога.
#   scripts/invite.sh              код на 5 человек и 7 дней
#   scripts/invite.sh 2 30         на 2 человек и 30 дней
#   scripts/invite.sh list         все коды: сколько использовано и до какого числа
#   scripts/invite.sh off <код>    закрыть код
# Работает внутри контейнера synapse: там есть Python, доступ к базе и адрес чата.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
exec docker compose exec -T synapse python - "$@" < invites/invites.py
