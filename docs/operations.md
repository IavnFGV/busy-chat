# Копии, переезд, неполадки

## Где что лежит
`/srv/services/busy-chat`: `postgres/` – база, `media/` – файлы чата (зашифрованы), `secrets/` – ключи сервера,
`config/` – собранные настройки (не править, их пишет `deploy/prepare.py`).

## Копии
Каждую ночь в 02:40 UTC `infra/scheduled-tasks/backup-to-drive-sync.sh` кладёт в `/srv/drive-sync/services/busy-chat`
только новое, а `infra-vps` отправляет это на Google Drive:
- **база** – раз в неделю целиком (`.full.zst`), в остальные ночи изменения относительно этого снимка (`.from-….zst`).
  Хранятся 7 последних копий и полные снимки, которые им нужны. Каждая копия сразу разворачивается и сверяется;
- **файлы чата** – только новые. Удалённое на сервере удаляется и из копии. Связаны жёсткими ссылками, место на диске
  дважды не занимают;
- **ключи сервера**.

`deploy/restore.sh` сам находит последнюю копию и её полный снимок. Другой день: `--dump <файл>`.

Сделать копию сейчас:
```bash
BUSY_CHAT_DATA_DIR=/srv/services/busy-chat bash infra/scheduled-tasks/backup-to-drive-sync.sh
```

## Переезд на другой сервер
1. Новый сервер: bootstrap из `infra-vps`.
2. Старый: остановить приём сообщений и снять последнюю копию.
   ```bash
   cd /opt/dockge/stacks/busy-chat
   docker compose stop router
   bash infra/scheduled-tasks/backup-to-drive-sync.sh && sudo drive-sync-push
   ```
3. Новый: забрать копии, поставить чат, восстановить.
   ```bash
   sudo drive-sync-push --restore
   git clone https://github.com/IavnFGV/busy-chat /opt/dockge/stacks/busy-chat
   cd /opt/dockge/stacks/busy-chat
   deploy/restore.sh
   deploy/deploy.sh
   ```
4. Проверить чат и звонок. Восстановить остальные сервисы, потом `sudo drive-sync-push --claim`: с этого дня копии
   отправляет новый сервер, старый перестаёт.
5. Поменять `VPS_HOST` и отпечаток в секретах GitHub.

IP сменился – сменился и адрес `nip.io`: всем войти заново по новому адресу и ввести ключ восстановления. Имена
`@maria:busy-garden.internal` и переписка прежние. `SERVER_NAME` в `deploy/prepare.py` не менять никогда.

## Неполадки
| Что | Куда смотреть |
| --- | --- |
| Сообщения есть, звонок не соединяется | Порты 7881/tcp и 7882/udp в firewall хостинга; `docker compose logs livekit lk-jwt-service` |
| Звонок не работает только в одной сети | Сеть закрывает эти порты. Отдельного TURN на 443 пока нет |
| Не уходит большой файл | Предел 1 ГБ: `CLIENT_MAX_BODY_SIZE` в `infra/service.env` и `max_upload_size` |
| Забыт пароль | `docker compose exec synapse hash_password -c /config/homeserver.yaml` выдаст строку; записать её: `docker compose exec postgres psql -h 127.0.0.1 -U synapse -c "UPDATE users SET password_hash='<строка>' WHERE name='@maria:busy-garden.internal'"` |

PostgreSQL на новую основную версию сам не переходит: снять копию, сменить образ, `deploy/restore.sh --replace`.
