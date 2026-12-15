#!/bin/sh
# Первичная настройка сервера (Ubuntu 24.04). Запускается с Mac, на сервере выполняется по SSH.
# Повторный запуск безопасен.
#   - обновления и автоматические security-обновления;
#   - файрвол: открыты только SSH, 80, 443;
#   - системный пользователь pocketbase и каталог /opt/pocketbase;
#   - PocketBase нужной версии и systemd-сервис с автоматическим HTTPS (Let's Encrypt) для домена.
set -eu
. "$(dirname "$0")/deploy.config.sh"

$SSH "$DEPLOY_HOST" "DOMAIN='$DEPLOY_DOMAIN' PB_VERSION='$PB_VERSION' REMOTE_DIR='$REMOTE_DIR' sh -s" <<'REMOTE'
set -eu
export DEBIAN_FRONTEND=noninteractive

apt-get update -q
apt-get upgrade -y -q
apt-get install -y -q unzip rsync ufw unattended-upgrades curl

ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable

id pocketbase >/dev/null 2>&1 || useradd --system --home-dir "$REMOTE_DIR" --shell /usr/sbin/nologin pocketbase
mkdir -p "$REMOTE_DIR"

case "$(uname -m)" in
    x86_64) ARCH=amd64 ;;
    aarch64) ARCH=arm64 ;;
    *) echo "Неизвестная архитектура: $(uname -m)" >&2; exit 1 ;;
esac

if ! "$REMOTE_DIR/pocketbase" --version 2>/dev/null | grep -q "$PB_VERSION"; then
    ARCHIVE="pocketbase_${PB_VERSION}_linux_${ARCH}.zip"
    curl -fsSL -o "/tmp/$ARCHIVE" "https://github.com/pocketbase/pocketbase/releases/download/v${PB_VERSION}/${ARCHIVE}"
    unzip -o -q "/tmp/$ARCHIVE" pocketbase -d "$REMOTE_DIR"
    rm "/tmp/$ARCHIVE"
fi

cat > /etc/systemd/system/pocketbase.service <<UNIT
[Unit]
Description=PocketBase (перемещения)
After=network-online.target
Wants=network-online.target

[Service]
User=pocketbase
Group=pocketbase
WorkingDirectory=$REMOTE_DIR
# с доменом в аргументе PocketBase слушает 80/443 и сам получает сертификат Let's Encrypt
# hooksWatch=false: перезапуском управляет deploy.sh; иначе выкладка вызывает два перезапуска подряд и остановка зависает
ExecStart=$REMOTE_DIR/pocketbase serve $DOMAIN www.$DOMAIN --hooksWatch=false --dir $REMOTE_DIR/pb_data --hooksDir $REMOTE_DIR/pb_hooks --migrationsDir $REMOTE_DIR/pb_migrations --publicDir $REMOTE_DIR/pb_public
TimeoutStopSec=15
# необязательные переменные (например, INTEGRATION_API_KEY для 1С)
EnvironmentFile=-/etc/pocketbase.env
Restart=always
RestartSec=5
AmbientCapabilities=CAP_NET_BIND_SERVICE
LimitNOFILE=4096

[Install]
WantedBy=multi-user.target
UNIT

chown -R pocketbase:pocketbase "$REMOTE_DIR"
systemctl daemon-reload
systemctl enable pocketbase

"$REMOTE_DIR/pocketbase" --version
echo "Сервер готов. Дальше: npm run deploy"
REMOTE
