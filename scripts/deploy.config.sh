# Общие настройки для server-setup.sh и deploy.sh. Любую переменную можно переопределить из окружения.
DEPLOY_HOST="${DEPLOY_HOST:-root@189.74.113.152}"
DEPLOY_DOMAIN="${DEPLOY_DOMAIN:-zimasilicz.online}"
SSH_KEY="${SSH_KEY:-$HOME/.ssh/silichi_ed25519}"
PB_VERSION="${PB_VERSION:-0.40.6}"
REMOTE_DIR="/opt/pocketbase"

SSH="ssh -i $SSH_KEY -o IdentitiesOnly=yes"
