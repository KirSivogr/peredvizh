#!/bin/sh
# Скачивает бинарник PocketBase нужной версии в ./pb
set -eu

PB_VERSION="${PB_VERSION:-0.40.6}"

case "$(uname -s)" in
    Darwin) OS="darwin" ;;
    Linux) OS="linux" ;;
    *) echo "Неподдерживаемая ОС: $(uname -s)" >&2; exit 1 ;;
esac

case "$(uname -m)" in
    arm64|aarch64) ARCH="arm64" ;;
    x86_64|amd64) ARCH="amd64" ;;
    *) echo "Неподдерживаемая архитектура: $(uname -m)" >&2; exit 1 ;;
esac

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
ARCHIVE="pocketbase_${PB_VERSION}_${OS}_${ARCH}.zip"
URL="https://github.com/pocketbase/pocketbase/releases/download/v${PB_VERSION}/${ARCHIVE}"

echo "Скачиваю ${URL}"
curl -fL -o "${ROOT_DIR}/pb/${ARCHIVE}" "${URL}"
unzip -o -q "${ROOT_DIR}/pb/${ARCHIVE}" pocketbase -d "${ROOT_DIR}/pb"
rm "${ROOT_DIR}/pb/${ARCHIVE}"
chmod +x "${ROOT_DIR}/pb/pocketbase"

"${ROOT_DIR}/pb/pocketbase" --version
