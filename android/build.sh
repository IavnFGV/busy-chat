#!/usr/bin/env bash
# Собирает APK из исходников, на которые уже наложен слой.
#   android/build.sh <каталог исходников> <куда положить APK>
# Нужны JDK 21 и Android SDK. Памяти – около 12 ГБ, поэтому обычно собирает GitHub Actions.
#
# Из окружения:
#   FORGETMENOT_HOMESERVER         адрес чата, чтобы человек его не вводил
#   FORGETMENOT_REPORT_URL, FORGETMENOT_REPORT_TOKEN   Report Hub; без них отзыв можно только сохранить в файл
#   FORGETMENOT_KEYSTORE, FORGETMENOT_KEYSTORE_PASSWORD   ключ подписи; без него получится пробная сборка
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
fail() { echo "build.sh: $*" >&2; exit 1; }
[ $# -eq 2 ] || fail "нужны два каталога: исходники и результат"
SRC="$(cd "$1" && pwd)"
mkdir -p "$2"
OUT="$(cd "$2" && pwd)"
[ -f "$(git -C "$SRC" rev-parse --absolute-git-dir)/forget-me-not-layer" ] || fail "сначала android/apply.sh $SRC"

# shellcheck source=android/upstream.env
source "$HERE/upstream.env"
build="$(cat "$HERE/BUILD")"
[[ "$build" =~ ^[0-9]{4}$ ]] || fail "в android/BUILD должно быть четыре цифры, а там «$build»"
export FORGETMENOT_VERSION="${UPSTREAM_TAG#v}"
export FORGETMENOT_BUILD="$((10#$build))"
export FORGETMENOT_VERSION_NAME="$FORGETMENOT_VERSION-build.$build"
FORGETMENOT_COMMIT="$(git -C "$HERE" rev-parse HEAD)"
export FORGETMENOT_COMMIT
name="forget-me-not-$FORGETMENOT_VERSION_NAME-arm64"
if [ -z "${FORGETMENOT_KEYSTORE:-}" ]; then
  name="$name-TEST"
  export FORGETMENOT_VERSION_NAME="$FORGETMENOT_VERSION_NAME-test"
  echo "Ключа подписи нет: пробная сборка, отдельное приложение «Незабудка (проба)»."
else
  [ -n "${FORGETMENOT_KEYSTORE_PASSWORD:-}" ] || fail "ключ есть, а FORGETMENOT_KEYSTORE_PASSWORD пуст"
  [ -n "${FORGETMENOT_HOMESERVER:-}" ] || fail "для настоящей сборки нужен FORGETMENOT_HOMESERVER"
fi
[ -n "${FORGETMENOT_HOMESERVER:-}" ] || echo "FORGETMENOT_HOMESERVER пуст: адрес чата придётся вводить руками."
[ -n "${FORGETMENOT_REPORT_TOKEN:-}" ] || echo "FORGETMENOT_REPORT_TOKEN пуст: отзыв можно будет только сохранить в файл."

# fdroid – вариант Element X без библиотек Google.
(cd "$SRC" && ./gradlew --stacktrace :app:assembleFdroidRelease)
apks=("$SRC"/app/build/outputs/apk/fdroid/release/*.apk)
[ ${#apks[@]} -eq 1 ] && [ -f "${apks[0]}" ] || fail "ждали один APK, получили: ${apks[*]}"
cp "${apks[0]}" "$OUT/$name.apk"
(cd "$OUT" && sha256sum "$name.apk" >"$name.apk.sha256")
echo "Готово: $OUT/$name.apk"
