#!/bin/sh
# Сборка и выкладка приложения: фронт, миграции и хуки → сервер, перезапуск PocketBase.
# Данные (pb_data) не трогаются; миграции применяются автоматически при старте.
set -eu
. "$(dirname "$0")/deploy.config.sh"
cd "$(dirname "$0")/.."

npm run build

# --delete удаляет на сервере только устаревшие файлы внутри этих трёх папок
rsync -az --delete -e "$SSH" pb/pb_migrations pb/pb_hooks pb/pb_public "$DEPLOY_HOST:$REMOTE_DIR/"

$SSH "$DEPLOY_HOST" "chown -R pocketbase:pocketbase $REMOTE_DIR && systemctl restart pocketbase && sleep 3 && systemctl is-active pocketbase"

curl -fsS "https://$DEPLOY_DOMAIN/api/health" && echo && echo "Готово: https://$DEPLOY_DOMAIN"
