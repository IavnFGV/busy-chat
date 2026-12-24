#!/usr/bin/env bash
# Накладывает слой Незабудки на исходники Element X Android.
#   android/apply.sh <каталог исходников>
# Каталога нет – скачает нужную версию сам. Повторный запуск с тем же слоем ничего не делает.
# Нужны git и Node, пакеты: npm ci в корне репозитория.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(dirname "$HERE")"
fail() { echo "apply.sh: $*" >&2; exit 1; }

[ $# -eq 1 ] || fail "укажите каталог исходников: android/apply.sh <каталог>"
# shellcheck source=android/upstream.env
source "$HERE/upstream.env"
[ -d "$ROOT/node_modules/sharp" ] || fail "нет пакета sharp, выполните npm ci в $ROOT"

if [ ! -e "$1" ]; then
  echo "Скачиваю Element X $UPSTREAM_TAG"
  # Снимки экранов Element лежат в LFS и для сборки не нужны.
  GIT_LFS_SKIP_SMUDGE=1 git -c advice.detachedHead=false clone --quiet --depth 1 --branch "$UPSTREAM_TAG" "$UPSTREAM_REPO" "$1"
fi
SRC="$(cd "$1" && pwd)"
[ "$(git -C "$SRC" rev-parse --show-toplevel 2>/dev/null)" = "$SRC" ] || fail "$SRC – не репозиторий Element X"
MARK="$(git -C "$SRC" rev-parse --absolute-git-dir)/forget-me-not-layer"

head="$(git -C "$SRC" rev-parse HEAD)"
[ "$head" = "$UPSTREAM_COMMIT" ] ||
  fail "в исходниках коммит $head, а в upstream.env $UPSTREAM_TAG – это $UPSTREAM_COMMIT"

# Отпечаток слоя: всё, из чего он состоит.
layer="$(cd "$ROOT" && find android/apply.sh android/gen.mjs android/upstream.env android/patches android/overlay \
  brand/flower.mjs brand/public/brand.css brand/public/fonts/Onest.ttf -type f -print0 |
  LC_ALL=C sort -z | xargs -0 sha256sum | sha256sum | cut -d' ' -f1)"
clean="git -C '$SRC' reset --hard && git -C '$SRC' clean -fd && rm -f '$MARK'"
if [ -f "$MARK" ]; then
  [ "$(cat "$MARK")" = "$layer" ] && { echo "Слой уже наложен, менять нечего."; exit 0; }
  fail "здесь лежит другой или недоделанный слой. Верните исходники и повторите: $clean"
fi
[ -z "$(git -C "$SRC" status --porcelain)" ] || fail "в исходниках есть чужие правки. Вернуть как было: $clean"

# Сначала проверяем всё, потом меняем: сломанное место видно сразу и целиком.
broken=0
for patch in "$HERE"/patches/*.patch; do
  git -C "$SRC" apply --check "$patch" || { echo "  ^ не ложится $(basename "$patch")" >&2; broken=1; }
done
while IFS= read -r -d '' file; do
  [ ! -e "$SRC/$file" ] || { echo "  в исходниках появился свой $file" >&2; broken=1; }
done < <(cd "$HERE/overlay" && find . -type f -printf '%P\0')
# Строка приложения заменяет строку модуля по имени. Нет такого имени – замена молча пропала бы.
for lang in values values-ru; do
  while IFS= read -r name; do
    grep -rqs --include='*.xml' "name=\"$name\"" "$SRC"/features/*/impl/src/main/res/"$lang" "$SRC"/libraries/*/src/main/res/"$lang" ||
      { echo "  в исходниках больше нет строки $name ($lang)" >&2; broken=1; }
  done < <(sed -n 's/.*<string name="\([^"]*\)".*/\1/p' "$HERE/overlay/app/src/main/res/$lang/forgetmenot.xml")
done
[ "$broken" = 0 ] || fail "Element X изменился в этих местах. Поправьте слой, исходники не тронуты."

echo "недоделан" >"$MARK"
for patch in "$HERE"/patches/*.patch; do git -C "$SRC" apply "$patch"; done
cp -R "$HERE/overlay/." "$SRC/"
node "$HERE/gen.mjs" "$SRC"
echo "$layer" >"$MARK"
echo "Слой наложен на Element X $UPSTREAM_TAG: $SRC"
