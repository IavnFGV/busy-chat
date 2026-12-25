# Незабудка для Android

Своё приложение поверх [Element X](https://github.com/element-hq/element-x-android). Код Element здесь не лежит и не
форкается: сборка берёт его по точному тегу и накладывает тонкий слой. Основано на открытом коде Element, с компанией
Element не связано.

| Где | Что |
| --- | --- |
| `upstream.env` | Тег Element X и коммит, с которым он сверяется |
| `BUILD` | Наш номер сборки, только растёт. Версия – как у Element X: `26.12.3-build.0001` |
| `patches/` | Правки чужих файлов: настройки, вход, две строки в настройках, без ссылки `matrix.to` в «Начать чат» |
| `overlay/` | Новые файлы: модуль `features/forgetmenot` (обновление, отзыв) и замены строк |
| `gen.mjs` | Иконки и картинки из `brand/flower.mjs`, цвета из `brand/public/brand.css` |
| `apply.sh`, `build.sh`, `check.sh` | Наложить слой, собрать, проверить готовый APK |

![Иконка в разных масках, значок уведомления и экран входа](../docs/images/android-icons.png)

## Что делает владелец один раз
1. **Решить про `applicationId`**: сейчас `io.github.iavnfgv.forgetmenot`. После первой установки его не меняют: для
   телефона это будет другое приложение, и старое не обновится.
2. **Создать ключ подписи** на своём компьютере и сохранить копию файла и пароля вне GitHub. Потерян ключ – обновить
   приложение нельзя, только удалить и поставить заново.
   ```bash
   keytool -genkeypair -storetype PKCS12 -keystore forgetmenot.p12 -alias forgetmenot \
     -keyalg RSA -keysize 4096 -validity 10000 -dname "CN=Forget-me-not"
   gh secret set ANDROID_KEYSTORE_BASE64 < <(base64 -w0 forgetmenot.p12)
   gh secret set ANDROID_KEYSTORE_PASSWORD
   ```
3. **Адрес чата**: `gh variable set FORGETMENOT_HOMESERVER`, значение вида `forget-me-not-<IP через дефис>.nip.io`.
4. **Отзывы**: в Report Hub добавить приложение `forget-me-not` и выпустить токен, затем `gh variable set REPORT_HUB_URL` и
   `gh secret set REPORT_HUB_UPLOAD_TOKEN`. Без них отзыв можно только сохранить в файл.

Адрес и токен отзывов попадают внутрь APK, а его может скачать любой. Токен поэтому годится только для отправки отзывов.

## Выпустить
1. Увеличить `BUILD`, написать `releases/<версия>-build.<номер>.md`: этот текст люди увидят на экране обновления.
2. Слить в `main`, дождаться зелёной сборки `Android`, поставить пробный APK на телефон.
3. `git tag -a android-v26.12.3-build.0001 -m "Незабудка 26.12.3, сборка 1"` и отправить тег. Дальше всё делает GitHub.

Без тега получается пробная сборка: отладочная подпись, имя «Незабудка (проба)», ставится рядом с настоящей.

## Перейти на новый Element X
1. Взять тег и его коммит: `git ls-remote --tags https://github.com/element-hq/element-x-android.git 'v*'`. У тега две
   строки, нужна та, что с `^{}`.
2. Вписать оба в `upstream.env`, увеличить `BUILD`, написать описание выпуска.
3. `npm ci && android/apply.sh /tmp/element-x`. Если место в исходниках изменилось, скрипт назовёт файл и ничего не тронет.
4. Поправить патч: внести правку в чистые исходники руками и снять `git diff -U1 -- <файлы>` в нужный файл `patches/`.

## Собрать у себя
Нужны JDK 21, Android SDK и около 12 ГБ свободной памяти.
```bash
android/apply.sh /tmp/element-x
FORGETMENOT_HOMESERVER=<адрес чата> android/build.sh /tmp/element-x /tmp/apk
```

## Уведомления
Это главное отличие от Element X из магазина. Ссылки ведут на код версии 26.12.3.

**Почему нельзя как в магазине.** Там уведомления идут через Google Firebase: телефон получает токен проекта Element
([ключи](https://github.com/element-hq/element-x-android/blob/v26.12.3/libraries/pushproviders/firebase/src/main/res/values/firebase.xml)),
а сервер шлёт на
[шлюз matrix.org](https://github.com/element-hq/element-x-android/blob/v26.12.3/libraries/pushproviders/firebase/src/main/kotlin/io/element/android/libraries/pushproviders/firebase/FirebaseConfig.kt),
у которого есть доступ к этому проекту. Element
[прямо пишет](https://github.com/element-hq/element-x-android/blob/v26.12.3/docs/notifications.md#push-in-the-matrix-federated-world):
своему приложению нужны свои ключи и свой шлюз. Поэтому мы собираем вариант `fdroid`, в нём Firebase нет совсем.

**Что работает сейчас.** Пока приложение открыто, сообщения и звонки приходят сразу. В фоне нужен
[UnifiedPush](https://unifiedpush.org): отдельное приложение-почтальон, например [ntfy](https://ntfy.sh).
- Поставить ntfy **до входа** в чат: приложение
  [само выберет](https://github.com/element-hq/element-x-android/blob/v26.12.3/libraries/push/impl/src/main/kotlin/io/element/android/libraries/push/impl/DefaultPushService.kt)
  первого найденного почтальона. Поставили позже – выбрать в «Настройки → Уведомления».
- Регистрация начинается только после подтверждения устройства ключом восстановления или другим устройством.
- Наш сервер шлёт на шлюз этого почтальона, у ntfy это `ntfy.sh`. Он видит адрес телефона в ntfy, номер события и комнаты, но не текст.
- Обоим приложениям разрешить работу в фоне без экономии батареи.

**Без ntfy и без Firebase в фоне не придёт ничего**, в том числе звонки. Запасного опроса сервера в Element X нет:
WorkManager в нём только
[дочитывает сообщение](https://github.com/element-hq/element-x-android/blob/v26.12.3/libraries/push/impl/src/main/kotlin/io/element/android/libraries/push/impl/workmanager/FetchPendingNotificationsWorker.kt)
после толчка. Приложение при входе само покажет ошибку «No distributors available».

**Чтобы ntfy был не нужен**, владельцу надо завести своё, это отдельная работа:
1. Проект Firebase с приложением `io.github.iavnfgv.forgetmenot`, его значения – вместо `firebase.xml` и `google_app_id`.
2. Свой шлюз [Sygnal](https://github.com/matrix-org/sygnal) на сервере с ключом этого проекта; `app_id` в нём –
   `PUSHER_APP_ID_RELEASE` из `patches/10-settings.patch`.
3. Адрес шлюза – в `firebasePushGateway()` службы `DefaultEnterpriseService`, сборка – `assembleGplayRelease`.

Второй путь – свой сервер ntfy рядом с чатом: приложение ntfy остаётся, но чужого сервера в цепочке нет.

## Что отправляет приложение
- **Серверу чата** – сообщения, файлы и звонки. Содержимое зашифровано от устройства до устройства.
- **GitHub** – запрос списка выпусков, когда открыт экран «Обновление». Сам по себе он не проверяется.
- **Автору** – отзыв, только по кнопке «Отправить». Весь текст виден на экране до отправки: версия, модель телефона,
  случайный номер установки и то, что написал человек. Сообщений, контактов и журналов там нет.
- **Почтальону уведомлений**, если он установлен, – номер события и комнаты, без текста.
- **Element** – ничего: статистика и отчёты об ошибках убраны из сборки.

## Чего пока нет
- Картинки к отзыву приложить нельзя.
- Карта при отправке места не показывается: нужен свой ключ MapTiler.
- Шрифт системный. Сами звуки уведомлений – от Element X, названия у них свои.
- На других языках, кроме русского и английского, в нескольких строках осталось слово Element.
- Только 64-битные телефоны, arm64.
