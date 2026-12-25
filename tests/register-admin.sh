#!/usr/bin/env bash
# Адрес странички не зарегистрировался – выпуск чата идёт дальше, негодная карточка не остаётся. Без сервера, секунды.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
WORK="$(mktemp -d)"; trap 'rm -rf "${WORK}"' EXIT
export HOST_SERVICE_REGISTRY_DIR="${WORK}" REGISTER_HELPER="${WORK}/register" PATH="${WORK}/bin:${PATH}"
mkdir "${WORK}/bin"
printf '#!/bin/sh\nexec "$@"\n' > "${WORK}/bin/sudo"
# shellcheck disable=SC2016   # $@ и ${RESULT} раскроет сама заглушка
printf '#!/bin/sh\necho "$@" > "%s/args"\ntouch "%s/busy-chat-admin.env"\nexit "${RESULT}"\n' "${WORK}" "${WORK}" > "${REGISTER_HELPER}"
chmod +x "${WORK}/bin/sudo" "${REGISTER_HELPER}"
card="${WORK}/busy-chat-admin.env"

RESULT=1 deploy/register-admin.sh 2>/dev/null
[[ ! -e "${card}" ]] || { echo "Осталась карточка, которая ни разу не заработала" >&2; exit 1; }
RESULT=0 deploy/register-admin.sh
[[ -e "${card}" ]] && grep -q -- "--skip-tasks" "${WORK}/args"
RESULT=1 deploy/register-admin.sh 2>/dev/null
[[ -e "${card}" ]] || { echo "Пропала рабочая карточка" >&2; exit 1; }
echo "ok   сбой регистрации странички не ломает выпуск"
