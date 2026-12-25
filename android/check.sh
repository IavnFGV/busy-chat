#!/usr/bin/env bash
# Проверяет готовый APK: наше ли в нём имя, номер, подпись и не осталось ли адресов Element.
#   android/check.sh <файл.apk>
# Нужен Android SDK, переменная ANDROID_HOME.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
[ $# -eq 1 ] || { echo "check.sh: укажите файл APK" >&2; exit 1; }
apk="$1"
tools="$(find "$ANDROID_HOME/build-tools" -mindepth 1 -maxdepth 1 -type d | sort -V | tail -1)"
work="$(mktemp -d)"
trap 'rm -r -- "$work"' EXIT
broken=0
want() { if grep -qaF -- "$2" "$1"; then echo "есть: $2"; else echo "НЕТ: $2" >&2; broken=1; fi; }
gone() { if grep -qaF -- "$2" "$1"; then echo "ОСТАЛОСЬ: $2" >&2; broken=1; else echo "убрано: $2"; fi; }

id=io.github.iavnfgv.forgetmenot; label="Незабудка"
case "$apk" in *-TEST.apk) id=$id.test; label="Незабудка (проба)" ;; esac
"$tools/aapt2" dump badging "$apk" >"$work/badging"
want "$work/badging" "package: name='$id' versionCode='$((10#$(cat "$HERE/BUILD") * 10))'"
want "$work/badging" "application-label:'$label'"
want "$work/badging" "native-code: 'arm64-v8a'"

# Строки: наши замены победили строки Element.
"$tools/aapt2" dump strings "$apk" >"$work/strings"
want "$work/strings" "Входящий звонок"
gone "$work/strings" "Входящий вызов Element Call"

# Код: отчёты и статистика никуда к Element не уходят.
unzip -p "$apk" 'classes*.dex' >"$work/dex"
gone "$work/dex" "rageshakes.element.io"
gone "$work/dex" "posthog.element.io"
gone "$work/dex" "Lio/sentry/"
gone "$work/dex" "Lcom/google/firebase/"

"$tools/apksigner" verify --print-certs "$apk" >"$work/cert"
cat "$work/cert"
case "$apk" in
  *-TEST.apk) want "$work/cert" "CN=Android Debug" ;;
  *) gone "$work/cert" "CN=Android Debug" ;;
esac
[ "$broken" = 0 ] || { echo "check.sh: APK собран не так, как задумано" >&2; exit 1; }
