#!/usr/bin/env bash
set -euo pipefail

if [[ "${EUID}" != 0 ]]; then
  echo 'Eseguire lo script con sudo.' >&2
  exit 1
fi
base="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
systemctl stop smart-dmx
if [[ -f /var/lib/smart-dmx/controller.sqlite ]]; then
  backup="/var/backups/smart-dmx-$(date -u +%Y%m%dT%H%M%SZ)"
  install -d -m 700 "$backup"
  for name in controller.sqlite controller.sqlite-wal controller.sqlite-shm; do
    if [[ -f "/var/lib/smart-dmx/$name" ]]; then
      install -m 600 "/var/lib/smart-dmx/$name" "$backup/$name"
    fi
  done
fi
bash "$base/install.sh"
